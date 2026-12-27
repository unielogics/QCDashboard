"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { uploadFile } from "@/lib/fileUpload";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BucketFileReviewPanel,
  type BucketFileReview,
  type BucketReviewFile,
} from "@/components/buckets/BucketFileReviewPanel";
import { Icon } from "@/components/design-system/Icon";
import { ConfirmDialog } from "@/components/design-system/ConfirmDialog";
import { LockedEvidenceBadge, UnlockedCopyRequestControl } from "@/components/application/LockedEvidenceStatus";
import { EvidenceIdentityWarning } from "@/components/application/EvidenceIdentityWarning";
import { BusinessNameDecision } from "@/components/application/BusinessNameDecision";
import { CreditPullLinkDrawer } from "@/components/application/CreditPullLinkDrawer";
import { OwnerCreditReportDrawer } from "@/components/application/OwnerCreditReportDrawer";
import { OwnerImportReview, canReviewOwnerCredit } from "@/components/application/OwnerImportReview";
import { RequirementCreditEvidence } from "@/components/application/RequirementCreditEvidence";
import { OwnerStatementsPanel } from "@/components/application/OwnerStatementsPanel";
import { Btn, Callout, CellChip, IconBtn, Input, Row, Sub, TableWorkspace, cx } from "@/components/ds";
import { ActionIcon } from "@/components/ds/ActionIcon";
import { useAuthedApi, useCurrentUser, useDevUser } from "@/hooks/useApi";
import { api } from "@/lib/api";
import { assetReportStatus, requiresBankUpdate } from "@/lib/plaidStatus";
import { isVisualQa, useConsoleAuth } from "@/lib/consoleAuth";
import { requestScopedRoomLink, type ScopedRoomRequest } from "@/lib/scopedRoomRequest";
import type {
  ApplicationBankState,
  ApplicationBankEvidenceFile,
  ApplicationProfile,
  ApplicationProgramReadiness,
  ApplicationRequirementEvidence,
  ApplicationSourceKind,
  FileCreditInvite,
  FileOwner,
  FileOwnerRequirementState,
  ProfileCreditLinkReport,
  RoomDeliveryReceipt,
  RoomRequestResult,
} from "@/lib/applicationProfile";
import {
  evidenceAnalysisLabel,
  evidenceActorLabel,
  evidenceCoverageLabel,
  evidenceDecisionLabel,
  evidenceDecisionTone,
  evidenceReasonLabel,
} from "@/lib/evidenceDecision";
import { lockedEvidencePresentation } from "@/lib/lockedEvidence";
import { documentUploadErrorMessage, passwordProtectedPdfUploadNotice, screenPdfUploads } from "@/lib/documentUpload";
import { editableOwnerName, needsOwnerName, ownerNameErrors, validateOwnerField, type EditableOwnerField } from "@/lib/ownerFieldValidation";
import { ownerCreditWords, reportWords } from "@/lib/creditLinks";
import { creditRequirementReceipts, creditStepCollection, ownerReportCollection, ownerStepReportCollection } from "@/lib/creditStepSync";

type OwnerDraft = {
  key: string;
  first_name: string;
  last_name: string;
  ownership_pct: string;
  email: string;
  phone: string;
  state: "unsaved" | "saving" | "invalid";
};

const EMPTY_DRAFT = { first_name: "", last_name: "", ownership_pct: "", email: "", phone: "" };
const EMPTY_BANK_EVIDENCE: ApplicationBankEvidenceFile[] = [];

function maskEmail(value: string | null) {
  if (!value || !value.includes("@")) return "Email missing";
  const [name, domain] = value.split("@");
  return `${name.slice(0, 2)}${"•".repeat(Math.max(2, Math.min(6, name.length - 2)))}@${domain}`;
}

function maskPhone(value: string | null) {
  const digits = (value ?? "").replace(/\D/g, "");
  return digits.length >= 4 ? `••• ••• ${digits.slice(-4)}` : "Phone missing";
}

function when(value: string | null) {
  if (!value) return "Never";
  return new Date(value).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export function ApplicationVerificationWorkspace({
  sourceKind,
  sourceId,
  resolvedProfileId,
  mode = "full",
  onReadyForStep2,
  onStateChange,
  programReadiness,
  programReadinessLoading = false,
  onProgramReadinessChange,
  onRefreshProgramReadiness,
  onOpenPrograms,
}: {
  sourceKind: ApplicationSourceKind;
  sourceId: string;
  /** An authorised file detail can supply the existing profile without POST resolve. */
  resolvedProfileId?: string | null;
  mode?: "full" | "owners" | "owners-credit" | "credit" | "banking" | "verification";
  onReadyForStep2?: () => void;
  onStateChange?: (state: FileOwnerRequirementState) => void;
  programReadiness?: ApplicationProgramReadiness | null;
  programReadinessLoading?: boolean;
  onProgramReadinessChange?: (readiness: ApplicationProgramReadiness) => void;
  onRefreshProgramReadiness?: () => Promise<unknown> | void;
  onOpenPrograms?: () => void;
}) {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  const initialView = mode === "banking" ? "banking" : mode === "credit" || mode === "verification" ? "credit" : "owners";
  const [view, setView] = useState<"owners" | "credit" | "banking">(initialView);
  const [ownershipReady, setOwnershipReady] = useState(false);
  const [hasNameEdits, setHasNameEdits] = useState(false);
  const profileQuery = useQuery({
    queryKey: ["application-profile", sourceKind, sourceId],
    queryFn: () => apiCall<ApplicationProfile>("/application-profiles/resolve", {
      method: "POST",
      body: JSON.stringify({ source_kind: sourceKind, source_id: sourceId }),
    }),
    enabled: Boolean(sourceId) && !resolvedProfileId,
  });
  const profileId = resolvedProfileId ?? profileQuery.data?.id ?? "";
  const activeProfileId = useRef(profileId);
  activeProfileId.current = profileId;
  const [creditReadinessError, setCreditReadinessError] = useState("");
  useEffect(() => {
    if (programReadiness === undefined || programReadiness?.profile_id === profileId || programReadinessLoading || !profileId || !onProgramReadinessChange) return;
    let current = true;
    setCreditReadinessError("");
    void apiCall<ApplicationProgramReadiness>(`/application-profiles/${profileId}/program-readiness`)
      .then((next) => { if (current) onProgramReadinessChange(next); })
      .catch((reason) => { if (current) setCreditReadinessError(reason instanceof Error ? reason.message : "The current credit conditions could not be loaded."); });
    return () => { current = false; };
  }, [apiCall, onProgramReadinessChange, profileId, programReadiness, programReadinessLoading]);
  const owners = useQuery({
    queryKey: ["application-profile-owners", profileId],
    queryFn: () => apiCall<FileOwner[]>(`/application-profiles/${profileId}/owners`),
    enabled: Boolean(profileId),
    refetchInterval: (query) => query.state.data?.some((owner) => owner.credit_report_import_status === "pending" || (owner.credit_pull_id && !owner.credit_report_available)) ? 15000 : false,
  });
  const verification = useQuery({
    queryKey: ["application-profile-verification", profileId],
    queryFn: () => apiCall<FileOwnerRequirementState>(`/application-profiles/${profileId}/verification`),
    enabled: Boolean(profileId),
  });
  const banks = useQuery({
    queryKey: ["application-profile-banks", profileId],
    queryFn: () => apiCall<ApplicationBankState>(`/application-profiles/${profileId}/banks`),
    enabled: Boolean(profileId) && mode !== "owners" && mode !== "owners-credit" && mode !== "credit",
    refetchInterval: (query) => (
      (query.state.data?.manual_statement_pending_count ?? 0)
      + (query.state.data?.evidence_processing_count ?? 0)
    ) > 0 ? 4000 : false,
    refetchOnWindowFocus: true,
  });
  const bankEvidenceRevision = banks.data ? JSON.stringify({
    files: banks.data.manual_statement_file_count,
    accepted: banks.data.manual_statement_accepted_count,
    pending: banks.data.manual_statement_pending_count,
    rejected: banks.data.manual_statement_rejected_count,
    failed: banks.data.manual_statement_failed_count,
    processing: banks.data.evidence_processing_count,
    months: banks.data.manual_statement_months,
    override: banks.data.manual_override,
  }) : "";
  useEffect(() => {
    if (!profileId || !bankEvidenceRevision) return;
    void qc.invalidateQueries({ queryKey: ["application-profile-verification", profileId] });
  }, [bankEvidenceRevision, profileId, qc]);
  const namesMissing = !owners.data || owners.isError || owners.data.some(needsOwnerName);
  const namesBlocked = namesMissing || hasNameEdits;
  const pendingConfirmation = owners.data?.some((owner) => owner.backfill_needs_review);
  const verified = useMemo(() => {
    const state = verification.data;
    return state && (namesBlocked || pendingConfirmation) ? { ...state, ready_for_step_2: false } : state;
  }, [verification.data, namesBlocked, pendingConfirmation]);
  useEffect(() => {
    if (verified) onStateChange?.(verified);
  }, [verified, onStateChange]);

  const refresh = async () => {
    const requestedProfileId = profileId;
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["application-profile-owners", profileId] }),
      qc.invalidateQueries({ queryKey: ["application-profile-verification", profileId] }),
      qc.invalidateQueries({ queryKey: ["application-profile-banks", profileId] }),
      qc.invalidateQueries({ queryKey: ["application-evidence-workspace", profileId] }),
      // A new owner, or a share that crosses 20%, changes who owes a statement.
      qc.invalidateQueries({ queryKey: ["owner-statements", profileId] }),
    ]);
    if (programReadiness !== undefined && onProgramReadinessChange && profileId) {
      const next = await apiCall<ApplicationProgramReadiness>(`/application-profiles/${profileId}/program-readiness`);
      if (activeProfileId.current === requestedProfileId) { onProgramReadinessChange(next); setCreditReadinessError(""); }
    } else if (onRefreshProgramReadiness) await onRefreshProgramReadiness();
  };

  if (!profileId && profileQuery.isLoading) return <div className="empty"><span className="spinner solo" />Preparing the application profile...</div>;
  if (!profileId && (profileQuery.isError || !profileQuery.data)) {
    return <Callout tone="bad" icon={<Icon name="alert" size={17} />}>{profileQuery.error instanceof Error ? profileQuery.error.message : "The application profile could not be opened."}</Callout>;
  }

  return (
    <div className="application-verification">
      {mode === "full" ? (
        <div className="application-verification-tabs" role="tablist" aria-label="Verification steps">
          <button type="button" className={view === "owners" ? "on" : undefined} onClick={() => setView("owners")}><span>1</span>Ownership &amp; credit</button>
          <button type="button" className={view === "banking" ? "on" : undefined} onClick={() => setView("banking")}><span>2</span>Business banking</button>
        </div>
      ) : null}
      {(mode === "owners" || mode === "owners-credit" || (mode === "full" && view === "owners")) ? (
        <OwnershipTable
          key={profileId}
          profileId={profileId}
          owners={owners.data ?? []}
          state={verified}
          onNameEdits={setHasNameEdits}
          loading={owners.isLoading || verification.isLoading}
          onRefresh={refresh}
          showContinue={mode === "owners"}
          readiness={programReadiness && programReadiness.profile_id === profileId ? programReadiness : programReadiness === undefined ? undefined : null}
          onReadinessChange={setOwnershipReady}
          onContinue={() => {
            if (mode === "full") setView("credit");
            onReadyForStep2?.();
          }}
        />
      ) : null}
      {(mode === "owners-credit" || mode === "credit" || mode === "verification" || (mode === "full" && view === "owners")) ? (
        namesBlocked && !owners.isLoading ? <Callout tone="warn">
          {owners.isError ? "Owner details could not be loaded. Refresh this file before collecting owner reports." : "Enter and save each owner’s first and last name before collecting owner reports or financial statements."}
        </Callout> : <CreditPanel
          profileId={profileId}
          owners={owners.data ?? []}
          state={verified}
          loading={owners.isLoading || verification.isLoading}
          onRefresh={refresh}
          readiness={programReadiness && programReadiness.profile_id === profileId ? programReadiness : programReadiness === undefined ? undefined : null}
          onOpenPrograms={onOpenPrograms}
          readinessError={creditReadinessError}
        />
      ) : null}
      {(mode === "owners-credit" || (mode === "full" && view === "owners")) && profileId && !namesBlocked && !pendingConfirmation ? <OwnerStatementsPanel profileId={profileId} onChanged={refresh} /> : null}
      {mode === "owners-credit" || (mode === "full" && view === "owners") ? <div className="row" style={{ justifyContent: "flex-end" }}><Btn variant="pri" disabled={!ownershipReady || !verified?.ready_for_step_2} onClick={() => { if (mode === "full") setView("banking"); else onReadyForStep2?.(); }}>{mode === "full" ? "Continue to banking" : "Continue to evidence"}<Icon name="arrowR" size={14} /></Btn></div> : null}
      {(mode === "banking" || (mode === "full" && view === "banking")) ? <BankingPanel profileId={profileId} sourceKind={sourceKind} sourceId={sourceId} state={verification.data} banks={banks.data} loading={verification.isLoading || banks.isLoading} onRefresh={refresh} /> : null}
    </div>
  );
}

function OwnershipTable({ profileId, owners, state, loading, onRefresh, onContinue, showContinue = true, onReadinessChange, onNameEdits, readiness }: {
  profileId: string;
  owners: FileOwner[];
  state?: FileOwnerRequirementState;
  loading: boolean;
  onRefresh: () => Promise<void>;
  onContinue: () => void;
  showContinue?: boolean;
  onReadinessChange?: (ready: boolean) => void;
  onNameEdits: (pending: boolean) => void;
  readiness?: ApplicationProgramReadiness | null;
}) {
  const apiCall = useAuthedApi();
  const [drafts, setDrafts] = useState<OwnerDraft[]>([]);
  const [nameEdits, setNameEdits] = useState<Record<string, Pick<FileOwner, "first_name" | "last_name">>>({});
  const [saveStates, setSaveStates] = useState<Record<string, "saving" | "saved" | "invalid">>({});
  const currentUser = useCurrentUser();
  const [reviewOwnerId, setReviewOwnerId] = useState<string | null>(null);
  const [reportOwnerId, setReportOwnerId] = useState<string | null>(null);
  const creditReceipts = creditRequirementReceipts(readiness);
  const [error, setError] = useState("");

  const createOwner = useMutation({
    mutationFn: (draft: OwnerDraft) => apiCall<FileOwner>(`/application-profiles/${profileId}/owners`, {
      method: "POST",
      body: JSON.stringify({
        first_name: draft.first_name.trim(),
        last_name: draft.last_name.trim(),
        ownership_pct: Number(draft.ownership_pct),
        email: draft.email.trim() || null,
        phone: draft.phone.trim() || null,
        is_primary: owners.length === 0,
      }),
    }),
    onSuccess: async (_row, draft) => {
      setDrafts((rows) => rows.filter((row) => row.key !== draft.key));
      setError("");
      await onRefresh();
    },
    onError: (reason, draft) => {
      setDrafts((rows) => rows.map((row) => row.key === draft.key ? { ...row, state: "invalid" } : row));
      setError(reason instanceof Error ? reason.message : "The owner could not be saved.");
    },
  });
  const patchOwner = useMutation({
    mutationFn: ({ ownerId, body }: { ownerId: string; body: Record<string, unknown> }) => apiCall<FileOwner>(`/application-profiles/${profileId}/owners/${ownerId}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
    onMutate: ({ ownerId }) => setSaveStates((current) => ({ ...current, [ownerId]: "saving" })),
    onSuccess: async (_row, input) => {
      setError("");
      await onRefresh();
      setSaveStates((current) => ({ ...current, [input.ownerId]: "saved" }));
      if ("first_name" in input.body || "last_name" in input.body) clearNameEdit(input.ownerId);
    },
    onError: (reason, input) => {
      setSaveStates((current) => ({ ...current, [input.ownerId]: "invalid" }));
      setError(reason instanceof Error ? reason.message : "The owner row could not be saved.");
    },
  });
  const deleteOwner = useMutation({
    mutationFn: (ownerId: string) => apiCall<void>(`/application-profiles/${profileId}/owners/${ownerId}`, { method: "DELETE" }),
    onSuccess: async (_, id) => { clearNameEdit(id); setError(""); await onRefresh(); },
    onError: (reason) => setError(reason instanceof Error ? reason.message : "The owner could not be removed."),
  });

  const serverTotal = state?.ownership_total ?? owners.reduce((sum, owner) => sum + Number(owner.ownership_pct ?? 0), 0);
  const draftTotal = drafts.reduce((sum, owner) => sum + (Number(owner.ownership_pct) || 0), 0);
  const total = Math.round((serverTotal + draftTotal) * 100) / 100;
  const editingNames = owners.some((owner) => nameEdits[owner.id]) || drafts.length > 0;
  const rowsSettled = !editingNames && owners.every((owner) => !saveStates[owner.id] || saveStates[owner.id] === "saved");
  const missingName = owners.some(needsOwnerName);
  const unconfirmed = owners.some((owner) => owner.backfill_needs_review);
  const ready = !loading && Boolean(state?.ready_for_step_2) && !state?.ownership_blockers.length && rowsSettled && owners.length > 0 && !missingName && !unconfirmed;
  useEffect(() => { onReadinessChange?.(ready); }, [ready, onReadinessChange]);
  useEffect(() => { onNameEdits(editingNames); }, [editingNames, onNameEdits]);

  function addOwner() {
    if (owners.length + drafts.length >= 5) return;
    setDrafts((rows) => [...rows, { ...EMPTY_DRAFT, key: crypto.randomUUID(), state: "unsaved" }]);
  }

  function updateDraft(key: string, field: keyof typeof EMPTY_DRAFT, value: string) {
    setDrafts((rows) => rows.map((row) => row.key === key ? { ...row, [field]: value, state: "unsaved" } : row));
  }

  function saveDraft(draft: OwnerDraft) {
    if (draft.state === "saving") return;
    const names = ownerNameErrors(draft);
    if (names.first_name || names.last_name) {
      setDrafts((rows) => rows.map((row) => row.key === draft.key ? { ...row, state: "invalid" } : row));
      return;
    }
    const checks = (["first_name", "last_name", "ownership_pct", "email"] as const)
      .map((field) => validateOwnerField(field, draft[field]));
    const invalid = checks.find((check) => check.error);
    if (invalid?.error) {
      setDrafts((rows) => rows.map((row) => row.key === draft.key ? { ...row, state: "invalid" } : row));
      setError(invalid.error);
      return;
    }
    setDrafts((rows) => rows.map((row) => row.key === draft.key ? { ...row, state: "saving" } : row));
    createOwner.mutate({ ...draft, state: "saving" });
  }

  function clearNameEdit(id: string) {
    setNameEdits((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
  }

  // Imported labels can leave both fields empty. Keep partial corrections local
  // until the pair is usable, then patch the same owner without changing shares.
  function saveName(owner: FileOwner) {
    const edited = nameEdits[owner.id];
    if (!edited || needsOwnerName(edited) || saveStates[owner.id] === "saving") return;
    const first_name = edited.first_name.trim();
    const last_name = edited.last_name.trim();
    if (first_name === owner.first_name && last_name === owner.last_name) {
      clearNameEdit(owner.id);
      return;
    }
    patchOwner.mutate({ ownerId: owner.id, body: { first_name, last_name } });
  }

  function save(owner: FileOwner, field: EditableOwnerField, raw: string) {
    const validation = validateOwnerField(field, raw);
    if (validation.error) {
      setSaveStates((current) => ({ ...current, [owner.id]: "invalid" }));
      setError(validation.error);
      return;
    }
    const value = validation.value;
    const previous = field === "ownership_pct" ? owner.ownership_pct : owner[field as keyof FileOwner];
    if (value === previous) {
      setSaveStates((current) => ({ ...current, [owner.id]: "saved" }));
      return;
    }
    setError("");
    patchOwner.mutate({ ownerId: owner.id, body: { [field]: value } });
  }

  return (
    <section className="verification-section">
      <header className="verification-section-head">
        <div><span className="lbl">Step 1</span><h3>Business ownership</h3><Sub>Every owner remains on the file. Owners at 20.00% or more require separate credit authorization. When the file asks for personal financial statements, each of those owners gives their own.</Sub></div>
        <div className={cx("ownership-meter", total === 100 && ready && "complete", total > 100 && "over")}>
          <strong className="num">{total.toFixed(2)}%</strong>
          <span>{total < 100 ? `${(100 - total).toFixed(2)}% remaining` : total > 100 ? `${(total - 100).toFixed(2)}% over` : ready ? "Fully allocated" : "Pending review"}</span>
        </div>
        <ActionIcon icon="plus" label={"Add owner"} onClick={addOwner} disabled={owners.length + drafts.length >= 5} />
      </header>

      {loading ? <div className="empty"><span className="spinner solo" />Loading ownership...</div> : (
        <TableWorkspace
          className="table-workspace--embedded"
          title="Business ownership"
          ariaLabel="Business ownership table"
          storageKey="application-business-ownership"
          focusLabel="Focus business ownership table"
        >
          <div className="tblwrap ownership-table-wrap">
            <table className="tbl ownership-table">
            <caption className="sr-only">Business ownership</caption>
            <thead><tr><th>First name</th><th>Last name</th><th>Ownership %</th><th>Personal email</th><th>Personal phone</th><th>Report collection</th><th>Save</th><th aria-label="Actions" /></tr></thead>
            <tbody>
              {owners.map((owner, index) => {
                const saveState = saveStates[owner.id] ?? "saved";
                const names = nameEdits[owner.id] ?? editableOwnerName(owner);
                const errors = ownerNameErrors(names);
                const invalidName = Boolean(errors.first_name || errors.last_name);
                const label = needsOwnerName(owner) ? `Owner ${index + 1}` : owner.full_name;
                const status = saveState === "saving" ? "Saving..." : invalidName ? "Name needed" :
                  saveState === "invalid" ? "Fix row" : nameEdits[owner.id] ? "Unsaved" : owner.backfill_needs_review ? "Review needed" : "Saved";
                const locked = owner.has_invite || Boolean(owner.credit_pulled_at);
                const collection = ownerStepReportCollection(owner, creditReceipts);
                return (
                  <tr key={owner.id}>
                    {(["first_name", "last_name"] as const).map((field) => {
                      const errorId = `owner-${owner.id}-${field}-error`;
                      return <td key={field}>
                        <Input aria-label={`${label} ${field.replace("_", " ")}`} placeholder={field === "first_name" ? "First name" : "Last name"}
                          aria-invalid={Boolean(errors[field])} aria-describedby={errors[field] ? errorId : undefined}
                          disabled={saveState === "saving"} value={names[field]} onBlur={() => saveName(owner)}
                          onChange={(event) => {
                            const value = event.target.value;
                            setNameEdits((current) => ({ ...current, [owner.id]: { ...names, [field]: value } }));
                          }} />
                        {errors[field] && <small id={errorId} className="owner-row-warning">{errors[field]}</small>}
                      </td>;
                    })}
                    <td><Input aria-label={`${label} ownership percentage`} className="num owner-percent" inputMode="decimal" defaultValue={owner.ownership_pct ?? ""} onBlur={(event) => save(owner, "ownership_pct", event.target.value)} /></td>
                    <td><Input aria-label={`${label} personal email`} type="email" defaultValue={owner.email ?? ""} onBlur={(event) => save(owner, "email", event.target.value)} /></td>
                    <td><Input aria-label={`${label} personal phone`} type="tel" defaultValue={owner.phone ?? ""} onBlur={(event) => save(owner, "phone", event.target.value)} /></td>
                    <td><CellChip tone={invalidName ? "warn" : readiness === null ? "mut" : owner.credit_required ? collection.tone : "mut"}>{invalidName ? "Awaiting name" : readiness === null ? "Checking report context…" : owner.credit_required ? collection.label : "Not required"}</CellChip>{owner.credit_required && !owner.credit_contact_complete ? <small className="owner-row-warning">Email + phone needed</small> : null}</td>
                    <td><CellChip tone={status === "Saved" ? "ok" : invalidName || saveState === "invalid" ? "bad" : owner.backfill_needs_review ? "warn" : "mut"}>{status}</CellChip>{owner.backfill_needs_review ? <div className="grid g4"><small className="owner-row-warning">Imported · confirmation needed</small>{canReviewOwnerCredit(currentUser.data?.role) ? <Btn size="sm" disabled={Boolean(nameEdits[owner.id]) || saveState === "saving"} onClick={() => setReviewOwnerId(owner.id)}>Review owner details</Btn> : null}</div> : null}</td>
                    <td className="r"><IconBtn aria-label={`Remove ${label}`} title={locked ? "Credit activity preserves this owner" : "Remove owner"} disabled={locked || deleteOwner.isPending} onClick={() => deleteOwner.mutate(owner.id)}><Icon name="trash" size={14} /></IconBtn></td>
                  </tr>
                );
              })}
              {drafts.map((draft) => {
                const pct = Number(draft.ownership_pct);
                const errors = ownerNameErrors(draft);
                const required = draft.ownership_pct !== "" && Number.isFinite(pct) && pct >= 20;
                return (
                  <tr key={draft.key} className="owner-draft-row">
                    {(["first_name", "last_name", "ownership_pct", "email", "phone"] as const).map((field) => {
                      const issue = (field === "first_name" || field === "last_name") && (draft[field] || draft.state === "invalid") ? errors[field] : null;
                      const errorId = `owner-${draft.key}-${field}-error`;
                      return <td key={field}><Input aria-label={`New owner ${field.replace("_", " ")}`} aria-invalid={Boolean(issue)} aria-describedby={issue ? errorId : undefined} className={field === "ownership_pct" ? "num owner-percent" : undefined} type={field === "email" ? "email" : field === "phone" ? "tel" : "text"} inputMode={field === "ownership_pct" ? "decimal" : undefined} value={draft[field]} onChange={(event) => updateDraft(draft.key, field, event.target.value)} onBlur={() => saveDraft(draft)} />{issue && <small className="owner-row-warning" id={errorId}>{issue}</small>}</td>;
                    })}
                    <td><CellChip tone={required ? "warn" : "mut"}>{required ? "iSoftPull required" : "Not required"}</CellChip></td>
                    <td><CellChip tone={draft.state === "invalid" ? "bad" : "mut"}>{draft.state === "saving" ? "Saving..." : draft.state === "invalid" ? "Complete row" : "Unsaved"}</CellChip></td>
                    <td className="r"><IconBtn aria-label="Remove unsaved owner" title="Remove owner" onClick={() => setDrafts((rows) => rows.filter((row) => row.key !== draft.key))}><Icon name="trash" size={14} /></IconBtn></td>
                  </tr>
                );
              })}
              {!owners.length && !drafts.length ? <tr><td colSpan={8}><div className="empty">Add every business owner to begin the verification schedule.</div></td></tr> : null}
            </tbody>
            </table>
          </div>
        </TableWorkspace>
      )}
      <OwnerImportReview profileId={profileId} owner={owners.find((owner) => owner.id === reviewOwnerId) ?? null} owners={owners} onClose={() => setReviewOwnerId(null)} onSaved={onRefresh} onViewReport={(owner) => setReportOwnerId(owner.id)} />
      <OwnerCreditReportDrawer key={reportOwnerId ?? "closed"} profileId={profileId} owner={owners.find((owner) => owner.id === reportOwnerId) ?? null} onClose={() => setReportOwnerId(null)} onImported={onRefresh} />
      {error ? <Callout tone="bad" icon={<Icon name="alert" size={16} />}>{error}</Callout> : null}
      <footer className="verification-section-footer">
        <div className="verification-blockers">
          {ready ? <span className="ready"><Icon name="check" size={12} />Ownership is ready. Evidence can be collected next.</span>
            : loading ? <span>Checking ownership…</span>
            : missingName ? <span>Enter each owner's first and last name as shown on their ID.</span>
            : unconfirmed ? <span>Confirm the imported owner details before continuing.</span>
            : state?.ownership_blockers.length ? state.ownership_blockers.map((blocker) => <span key={blocker}><Icon name="x" size={12} />{blocker}</span>)
            : <span>{rowsSettled ? "Review the ownership details before continuing." : "Finish saving each owner before continuing."}</span>}
        </div>
        {showContinue ? <Btn variant="pri" disabled={!ready} onClick={onContinue}>Continue to evidence<Icon name="arrowR" size={14} /></Btn> : null}
      </footer>
    </section>
  );
}

function CreditPanel({ profileId, owners, state, loading, onRefresh, readiness, onOpenPrograms, readinessError }: {
  profileId: string;
  owners: FileOwner[];
  state?: FileOwnerRequirementState;
  loading: boolean;
  onRefresh: () => Promise<void>;
  readiness?: ApplicationProgramReadiness | null;
  onOpenPrograms?: () => void;
  readinessError?: string;
}) {
  const apiCall = useAuthedApi();
  const currentUser = useCurrentUser();
  const requiredOwners = owners.filter((owner) => owner.credit_required);
  const receipts = creditRequirementReceipts(readiness);
  const collection = creditStepCollection(owners, receipts);
  const legacyOwners = requiredOwners.filter((owner) => !collection.coveredOwnerIds.has(owner.id));
  const shownOwnerIds = new Set<string>();
  const [links, setLinks] = useState<Record<string, string>>({});
  const [alsoText, setAlsoText] = useState(false);
  const [error, setError] = useState("");
  const [linkOwner, setLinkOwner] = useState<FileOwner | null>(null);
  const [reportOwnerId, setReportOwnerId] = useState<string | null>(null);
  const [linkNotice, setLinkNotice] = useState("");
  const unlink = useMutation({
    mutationFn: ({ ownerId }: { ownerId: string }) => apiCall<FileOwner>(`/application-profiles/${profileId}/owners/${ownerId}/credit-link`, { method: "DELETE" }),
    onSuccess: async (updated) => {
      setError("");
      setLinkNotice(`${updated.full_name}'s credit step is pending again; the pull itself stays on record.`);
      await onRefresh();
    },
    onError: (reason) => setError(reason instanceof Error ? reason.message : "The pull could not be unlinked."),
  });
  const autoLink = useMutation({
    mutationFn: () => apiCall<ProfileCreditLinkReport>(`/application-profiles/${profileId}/credit-links/auto`, { method: "POST" }),
    onSuccess: async (result) => {
      setError("");
      const lines = [
        `${reportWords(result)}.`,
        ...result.linked.map((item) => `${item.words}.`),
        ...result.waiting.map((item) => `${item.owner_name}: ${item.reason}.`),
      ];
      setLinkNotice(lines.join(" "));
      await onRefresh();
    },
    onError: (reason) => setError(reason instanceof Error ? reason.message : "The pulls could not be matched."),
  });

  const invite = useMutation({
    mutationFn: ({ ownerId }: { ownerId: string }) => apiCall<FileCreditInvite>(`/application-profiles/${profileId}/owners/${ownerId}/credit-invite`, { method: "POST", body: JSON.stringify({ channel: alsoText ? "sms" : "email" }) }),
    onSuccess: async (result) => {
      if (result.path) setLinks((current) => ({ ...current, [result.owner_id]: `${window.location.origin}${result.path}` }));
      setError(result.delivered ? "" : result.detail);
      await onRefresh();
    },
    onError: (reason) => setError(reason instanceof Error ? reason.message : "The authorization could not be sent."),
  });
  const inviteAll = useMutation({
    mutationFn: () => apiCall<{ items: FileCreditInvite[] }>(`/application-profiles/${profileId}/owners/credit-invites`, { method: "POST", body: JSON.stringify({ channel: alsoText ? "sms" : "email", owner_ids: collection.missingOwnerIds }) }),
    onSuccess: async (result) => {
      const next: Record<string, string> = {};
      result.items.forEach((item) => { if (item.path) next[item.owner_id] = `${window.location.origin}${item.path}`; });
      setLinks((current) => ({ ...current, ...next }));
      setError("");
      await onRefresh();
    },
    onError: (reason) => setError(reason instanceof Error ? reason.message : "The authorizations could not be sent."),
  });

  if (loading) return <div className="empty"><span className="spinner solo" />Loading verification...</div>;
  return (
    <div className="verification-stack">
      <section className="verification-section">
        <header className="verification-section-head">
          <div><h3>{readiness === undefined ? "Owner credit reports" : "Owner reports and program credit"}</h3><Sub>{readiness === undefined ? "Link an existing report or request authorization for each required owner." : "Report collection and the selected program's credit conditions use the same records as Documents."}</Sub></div>
          <CellChip tone={readiness === null ? "mut" : collection.complete ? "ok" : "warn"}>{readiness === null ? "Checking report collection…" : `${collection.received} of ${collection.required} reports received`}</CellChip>
          <Btn disabled={!currentUser.data || autoLink.isPending || !collection.missingOwnerIds.length} onClick={() => autoLink.mutate()} title="Match missing owners to an existing completed pull"><Icon name="link" size={14} />{autoLink.isPending ? "Matching..." : "Link automatically"}</Btn><Btn variant="pri" disabled={!currentUser.data || readiness === null || !state?.ready_for_step_2 || !collection.missingOwnerIds.length || inviteAll.isPending} onClick={() => inviteAll.mutate()}><Icon name="send" size={14} />Send missing authorizations</Btn>
        </header>
        {readiness === null ? <Callout tone="warn">{readinessError || "The selected program's credit conditions are loading. Refresh before recording a program decision."}<div><ActionIcon icon="refresh" label={"Refresh credit details"} onClick={() => void onRefresh().catch((reason) => setError(reason instanceof Error ? reason.message : "Credit details could not refresh."))} /></div></Callout> : null}
        {receipts.map(({ requirement, credit, programNames }) => {
          const omitOwnerIds = credit.owners.filter((source) => shownOwnerIds.has(source.owner_id)).map((source) => source.owner_id);
          credit.owners.forEach((source) => shownOwnerIds.add(source.owner_id));
          return <RequirementCreditEvidence key={requirement.requirement_key} profileId={profileId} credit={credit} requirementKey={requirement.requirement_key} programNames={programNames} omitOwnerIds={omitOwnerIds} onRefresh={onRefresh} onOpenPrograms={onOpenPrograms} collectionActions={(owner, source) => <>
            {source.status === "missing" && !source.credit_pull_id && !owner.credit_pull_id ? <Btn size="sm" disabled={!currentUser.data || !state?.ready_for_step_2 || !owner.credit_contact_complete || invite.isPending} onClick={() => invite.mutate({ ownerId: owner.id })}><Icon name="mail" size={13} />Send authorization</Btn> : null}
            {currentUser.data && !canReviewOwnerCredit(currentUser.data.role) ? <Btn size="sm" onClick={() => setLinkOwner(owner)}><Icon name="link" size={13} />{owner.credit_pull_id ? "Change pull" : "Link a pull"}</Btn> : null}
            {currentUser.data && owner.credit_pull_id ? <ActionIcon icon="link" label={"Unlink"} disabled={unlink.isPending} onClick={() => unlink.mutate({ ownerId: owner.id })} title="Unlink the owner; the existing report stays on record" /> : null}
            {links[owner.id] ? <IconBtn aria-label={`Copy ${owner.full_name} secure link`} title="Copy secure link" onClick={() => void navigator.clipboard.writeText(links[owner.id])}><Icon name="copy" size={14} /></IconBtn> : null}
          </>} />;
        })}
        <div className="credit-owner-grid">
          {(readiness === null ? [] : legacyOwners).map((owner) => {
            const status = ownerReportCollection(owner);
            const freshLink = links[owner.id];
            return (
              <article key={owner.id} className={cx("credit-owner-box", status.tone === "ok" && "complete")}>
                <header><span className="credit-owner-avatar">{owner.first_name.slice(0, 1)}{owner.last_name.slice(0, 1)}</span><div className="grow"><b>{owner.full_name}</b><Sub>{Number(owner.ownership_pct ?? 0).toFixed(2)}% ownership</Sub></div><CellChip tone={status.tone}>{status.label}</CellChip></header>
                <dl><div><dt>Email</dt><dd>{maskEmail(owner.email)}</dd></div><div><dt>Phone</dt><dd>{maskPhone(owner.phone)}</dd></div><div><dt>Last activity</dt><dd>{when(owner.credit_pulled_at || owner.invite_opened_at || owner.invite_sent_at)}</dd></div>{owner.credit_pulled_at ? <div><dt>Result</dt><dd>{owner.credit_tier ? `${owner.credit_tier} · ` : ""}{ownerCreditWords(owner)}</dd></div> : null}</dl>
                {owner.credit_collection_reason || owner.credit_attention ? <div className="warnline credit-owner-attention">{owner.credit_collection_reason || owner.credit_attention}</div> : null}
                {owner.credit_risk ? <button type="button" className={`credit-risk-link ${owner.credit_risk.high_count ? "is-high" : ""}`} onClick={() => setReportOwnerId(owner.id)}><Icon name="alert" size={14} />{owner.credit_risk.flag_count ? `${owner.credit_risk.flag_count} review flags · ${owner.credit_risk.high_count} high priority` : "No supported risk flags detected"}<Icon name="arrowR" size={13} /></button> : null}
                <footer>{owner.credit_pull_id ? <Btn onClick={() => setReportOwnerId(owner.id)}><Icon name="doc" size={13} />View credit report</Btn> : null}<Btn disabled={!currentUser.data || !state?.ready_for_step_2 || !owner.credit_contact_complete || !collection.missingOwnerIds.includes(owner.id) || Boolean(owner.credit_pull_id) || invite.isPending} onClick={() => invite.mutate({ ownerId: owner.id })}><Icon name="mail" size={13} />{owner.invite_sent_at ? "Resend" : "Send authorization"}</Btn>{freshLink ? <IconBtn aria-label={`Copy ${owner.full_name} secure link`} title="Copy secure link" onClick={() => void navigator.clipboard.writeText(freshLink)}><Icon name="copy" size={14} /></IconBtn> : null}<Btn disabled={!currentUser.data} onClick={() => setLinkOwner(owner)} title={owner.credit_pull_id ? "Point the owner at a different pull" : "Point the owner at a completed pull"}><Icon name="link" size={13} />{owner.credit_pull_id ? "Change pull" : "Link a pull"}</Btn>{owner.credit_pull_id ? <ActionIcon icon="link" label={"Unlink"} disabled={!currentUser.data || unlink.isPending} onClick={() => unlink.mutate({ ownerId: owner.id })} title="The credit step goes back to pending; the pull stays on record" /> : null}</footer>
              </article>
            );
          })}
          {!requiredOwners.length ? <div className="empty">No owner currently meets the 20.00% credit threshold.</div> : null}
        </div>
        <label className="verification-sms"><input type="checkbox" checked={alsoText} onChange={(event) => setAlsoText(event.target.checked)} />Also send by SMS when the exact owner has transactional consent</label>
      </section>

      {linkNotice ? <Callout tone="acc" icon={<Icon name="link" size={16} />}>{linkNotice}</Callout> : null}
      <OwnerCreditReportDrawer key={reportOwnerId ?? "closed"} profileId={profileId} owner={owners.find((owner) => owner.id === reportOwnerId) ?? null} onClose={() => setReportOwnerId(null)} onImported={onRefresh} />
      <CreditPullLinkDrawer
        profileId={profileId}
        owner={linkOwner}
        open={Boolean(linkOwner)}
        onClose={() => setLinkOwner(null)}
        onLinked={async (updated) => {
          setLinkNotice(`${updated.full_name}: ${ownerCreditWords(updated)}.`);
          await onRefresh();
        }}
      />

      {error ? <Callout tone="bad" icon={<Icon name="alert" size={16} />}>{error}</Callout> : null}
    </div>
  );
}

export function BankingPanel({ profileId, sourceKind, sourceId, state, banks, loading, onRefresh, showStatementUploader = true, statementEvidence, onPreviewEvidence, onRequestUnlockedCopy, unlockedCopyRequestingFileId }: {
  profileId: string;
  sourceKind: ApplicationSourceKind;
  sourceId: string;
  state?: FileOwnerRequirementState;
  banks?: ApplicationBankState;
  loading: boolean;
  onRefresh: () => Promise<void>;
  showStatementUploader?: boolean;
  statementEvidence?: ApplicationBankEvidenceFile[] | ApplicationRequirementEvidence[];
  onPreviewEvidence?: (fileId: string) => void;
  onRequestUnlockedCopy?: (fileId: string, fileName: string, retryFailed?: boolean, copyRoomLink?: boolean) => Promise<void> | void;
  unlockedCopyRequestingFileId?: string | null;
}) {
  const apiCall = useAuthedApi();
  const currentUser = useCurrentUser();
  const devUser = useDevUser(), { getToken } = useConsoleAuth();
  const authScope = currentUser.authReady === true && currentUser.data ? currentUser.authScope ?? null : null;
  const roomScope = JSON.stringify([authScope, currentUser.data?.role ?? null, profileId]);
  const activeRoomScope = useRef(roomScope); activeRoomScope.current = roomScope;
  const roomLifetime = useRef<{ scopeKey: string; controller: AbortController } | null>(null);
  const roomCurrent = () => activeRoomScope.current === roomScope && roomLifetime.current?.scopeKey === roomScope && !roomLifetime.current.controller.signal.aborted && Boolean(authScope && profileId);
  const picker = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadState, setUploadState] = useState("");
  const [error, setError] = useState("");
  const [roomFeedback, setRoomFeedback] = useState<{ scopeKey: string; result: RoomRequestResult | null; error: string } | null>(null);
  useEffect(() => {
    const controller = new AbortController(); roomLifetime.current = { scopeKey: roomScope, controller }; setRoomFeedback(null);
    return () => { controller.abort(); if (roomLifetime.current?.controller === controller) roomLifetime.current = null; };
  }, [roomScope]);
  const visibleRoom = authScope && roomFeedback?.scopeKey === roomScope ? roomFeedback : null;
  const secureLink = visibleRoom?.result?.room_url ?? "";
  const deliveryResult = visibleRoom?.result ?? null;
  const [bankTab, setBankTab] = useState<"connections" | "statements" | "assets">("connections");
  const [overrideReason, setOverrideReason] = useState("");
  const [assetReview, setAssetReview] = useState(false);
  const [policyChange, setPolicyChange] = useState<{
    assets_enabled: boolean;
    statements_enabled: boolean;
  } | null>(null);
  const [policyNote, setPolicyNote] = useState("");
  const [selectedStatementFileId, setSelectedStatementFileId] = useState<string | null>(null);
  const [selectedStatementHash, setSelectedStatementHash] = useState<string | undefined>();
  const [identityPending, setIdentityPending] = useState(false);
  const statementFiles: ApplicationBankEvidenceFile[] = statementEvidence?.length
    ? statementEvidence
    : banks?.manual_statement_files ?? EMPTY_BANK_EVIDENCE;
  const selectedStatementFile = statementFiles.find((file) => file.file_id === selectedStatementFileId) ?? null;
  const statementReviewFiles = useMemo<BucketReviewFile[]>(() => statementFiles.map((file) => ({
    id: file.file_id,
    file_name: file.file_name,
    content_type: file.content_type ?? (file.file_name.toLocaleLowerCase().endsWith(".pdf") ? "application/pdf" : "application/octet-stream"),
    size_bytes: file.size_bytes,
    created_at: file.created_at,
    is_password_protected: Boolean(lockedEvidencePresentation({
      fileName: file.file_name,
      isPasswordProtected: file.is_password_protected,
      analysisStatus: file.analysis_status,
      analysisReasonCode: file.analysis_reason_code,
      analysisDetail: file.analysis_detail,
      decisionReasonCode: file.ai_reason_code,
      decisionExplanation: file.ai_explanation,
    })),
  })), [statementFiles]);
  const selectedReviewId = selectedStatementFile?.file_id ?? "";
  const selectedReviewName = selectedStatementFile?.file_name ?? "";
  const selectedReviewContentType = selectedStatementFile?.content_type
    ?? (selectedReviewName.toLocaleLowerCase().endsWith(".pdf") ? "application/pdf" : "application/octet-stream");
  const selectedReviewSize = selectedStatementFile?.size_bytes;
  const selectedReviewCreatedAt = selectedStatementFile?.created_at;
  const selectedLockedEvidence = selectedStatementFile ? lockedEvidencePresentation({
    fileName: selectedStatementFile.file_name,
    isPasswordProtected: selectedStatementFile.is_password_protected,
    analysisStatus: selectedStatementFile.analysis_status,
    analysisReasonCode: selectedStatementFile.analysis_reason_code,
    analysisDetail: selectedStatementFile.analysis_detail,
    decisionReasonCode: selectedStatementFile.ai_reason_code,
    decisionExplanation: selectedStatementFile.ai_explanation,
  }) : null;
  const selectedStatementPasswordProtected = Boolean(selectedLockedEvidence);
  const selectedStatementReviewFile = useMemo<BucketReviewFile | null>(() => selectedReviewId ? ({
    id: selectedReviewId,
    file_name: selectedReviewName,
    content_type: selectedReviewContentType,
    size_bytes: selectedReviewSize,
    created_at: selectedReviewCreatedAt,
    is_password_protected: selectedStatementPasswordProtected,
  }) : null, [selectedReviewContentType, selectedReviewCreatedAt, selectedReviewId, selectedReviewName, selectedReviewSize, selectedStatementPasswordProtected]);
  const loadStatementReview = useCallback(async (): Promise<BucketFileReview> => {
    if (!selectedStatementReviewFile) throw new Error("Bank statement file is no longer available.");
    const hashQuery = selectedStatementHash ? `?expected_content_hash=${encodeURIComponent(selectedStatementHash)}` : "";
    const signed = await apiCall<{ url: string; expires_in: number; sheets?: BucketFileReview["sheets"] }>(`/application-profiles/${profileId}/evidence/files/${selectedStatementReviewFile.id}/url${hashQuery}`);
    return { file: selectedStatementReviewFile, preview_url: signed.url, annotations: [], sheets: signed.sheets ?? null };
  }, [apiCall, profileId, selectedStatementReviewFile, selectedStatementHash]);
  const previewStatement = useCallback((fileId: string) => {
    if (onPreviewEvidence) onPreviewEvidence(fileId);
    else { setSelectedStatementHash(statementFiles.find((file) => file.file_id === fileId)?.identity_association?.content_hash ?? undefined); setSelectedStatementFileId(fileId); }
  }, [onPreviewEvidence, statementFiles]);
  const deliveries = useQuery({
    queryKey: ["application-room-deliveries", profileId, authScope, currentUser.data?.role ?? null],
    queryFn: async ({ signal }) => {
      const result = await apiCall<RoomDeliveryReceipt[]>(`/application-profiles/${profileId}/room/deliveries`, { signal });
      if (activeRoomScope.current !== roomScope) throw new DOMException("The active account or file changed.", "AbortError");
      return result;
    },
    enabled: Boolean(profileId && authScope),
    retry: false,
  });
  useEffect(() => {
    if ((banks?.manual_statement_file_count ?? 0) > 0 && !(banks?.items ?? []).some((item) => item.status !== "removed")) {
      setBankTab("statements");
    }
  }, [banks?.items, banks?.manual_statement_file_count]);

  const invite = useMutation({
    mutationFn: (captured: ScopedRoomRequest) => requestScopedRoomLink<RoomRequestResult>(captured, { api, getToken, devUser, allowDevIdentity: isVisualQa, purpose: "business_banking" }),
    retry: false,
    onSuccess: (result, captured) => {
      if (captured.signal.aborted || !captured.current()) return;
      setRoomFeedback({ scopeKey: captured.scopeKey, result, error: result.overall_status === "failed" ? "The secure room remains active, but email delivery failed." : "" });
      setError("");
      void deliveries.refetch();
    },
    onError: (reason, captured) => { if (!captured.signal.aborted && captured.current()) setRoomFeedback({ scopeKey: captured.scopeKey, result: null, error: reason instanceof Error ? reason.message : "The bank request could not be sent." }); },
  });
  const invitePending = invite.isPending && invite.variables?.scopeKey === roomScope && !invite.variables.signal.aborted;
  const startRoomRequest = (channel: "email" | "none") => { if (roomCurrent() && !invitePending) invite.mutate({ scopeKey: roomScope, profileId, channel, signal: roomLifetime.current!.controller.signal, current: roomCurrent }); };
  const override = useMutation({
    mutationFn: () => apiCall<ApplicationBankState>(`/application-profiles/${profileId}/banks/manual-override`, { method: "POST", body: JSON.stringify({ reason: overrideReason.trim() }) }),
    onSuccess: async () => { setOverrideReason(""); setError(""); await onRefresh(); },
    onError: (reason) => setError(reason instanceof Error ? reason.message : "Manual statement evidence could not be approved."),
  });
  const retryAnalysis = useMutation({
    mutationFn: (fileId: string) => apiCall(`/application-profiles/${profileId}/evidence/${fileId}/reanalyze`, { method: "POST" }),
    onSuccess: async () => { setError(""); await onRefresh(); },
    onError: (reason) => setError(reason instanceof Error ? reason.message : "AI analysis could not be retried."),
  });
  const createAssetReport = useMutation({
    mutationFn: () => apiCall(`/application-profiles/${profileId}/asset-reports`, { method: "POST", body: JSON.stringify({ days_requested: 210 }) }),
    onSuccess: async () => { setAssetReview(false); setError(""); await onRefresh(); },
    onError: (reason) => setError(reason instanceof Error ? reason.message : "The Asset Report could not be requested."),
  });
  const updatePolicy = useMutation({
    mutationFn: (next: { assets_enabled: boolean; statements_enabled: boolean }) =>
      apiCall<ApplicationBankState>(`/application-profiles/${profileId}/banks/settings`, {
        method: "PATCH",
        body: JSON.stringify({
          ...next,
          acknowledged: true,
          note: policyNote.trim() || null,
        }),
      }),
    onSuccess: async () => {
      setPolicyChange(null);
      setPolicyNote("");
      setError("");
      await onRefresh();
    },
    onError: (reason) =>
      setError(reason instanceof Error ? reason.message : "The Plaid products could not be updated."),
  });

  async function uploadFiles(files: File[]) {
    if (sourceKind !== "intake" || !files.length) return;
    setUploading(true); setError("");
    let uploaded = 0;
    try {
      const screened = await screenPdfUploads(files);
      for (const file of screened.uploadable) {
        setUploadState(`Uploading ${file.name} · ${uploaded + 1} of ${files.length}`);
        await uploadFile(
          { initPath: `/admin/ai-underwriter-leads/${sourceId}/files/upload-init`, completePath: `/admin/ai-underwriter-leads/${sourceId}/files/complete`, call: apiCall },
          file,
          { requestedDocumentId: null, storageRejectedMessage: (rejected) => `${rejected.name} could not be uploaded.` },
        );
        uploaded += 1;
      }
      setUploadState(uploaded ? `${uploaded} statement file${uploaded === 1 ? "" : "s"} uploaded and queued for extraction.` : "");
      if (uploaded || screened.rejected.length) await onRefresh();
      if (screened.rejected.length) setError(passwordProtectedPdfUploadNotice(screened.rejected));
    } catch (reason) {
      setError(documentUploadErrorMessage(reason, "Bank statements could not be uploaded."));
    } finally {
      setUploading(false); setDragging(false);
      if (picker.current) picker.current.value = "";
    }
  }

  if (loading) return <div className="empty"><span className="spinner solo" />Loading business banking...</div>;
  const connections = (banks?.items ?? []).filter((item) => item.status !== "removed");
  const connected = connections.filter(item => item.status === "active");
  const reports = (banks?.asset_reports ?? []).filter(report => report.status !== "removed" && report.environment === banks?.environment);
  const canRequestReport = banks?.enabled && banks.assets_enabled && banks.consent_product_scope?.includes("assets")
    && connected.some(item => item.products.includes("assets") && item.update_mode_reason !== "no_bank_accounts")
    && !["pending", "ready"].includes(reports[0]?.status);
  const evidenceSummary = banks?.evidence_summary;
  const manualMonths = evidenceSummary?.bank_statement_months ?? banks?.manual_statement_months ?? [];
  const requiredMonths = evidenceSummary?.bank_statement_required_months ?? 6;
  const manualFileCount = evidenceSummary?.bank_statement_file_count ?? banks?.manual_statement_file_count ?? 0;
  const manualAcceptedCount = evidenceSummary?.bank_statement_accepted_count ?? banks?.manual_statement_accepted_count ?? 0;
  const manualPendingCount = evidenceSummary?.bank_statement_processing_count ?? banks?.manual_statement_pending_count ?? 0;
  const manualRejectedCount = evidenceSummary
    ? evidenceSummary.bank_statement_needs_more_count + evidenceSummary.bank_statement_rejected_count
    : banks?.manual_statement_rejected_count ?? 0;
  const manualFailedCount = evidenceSummary?.bank_statement_failed_count ?? banks?.manual_statement_failed_count ?? 0;
  const manualUnassignedCount = statementFiles.filter((file) => !file.ai_decision && file.analysis_status === "completed").length;
  const hasManualEvidence = manualFileCount > 0;
  const needsClientBankRequest = !state?.business_banking_complete;
  // Both kinds of bank request count as the latest ask: the neutral one this
  // panel sends and the Plaid-named one the bar above it sends.
  const bankDeliveries = (deliveries.data ?? []).filter((receipt) => receipt.action_kind === "business_banking_reminder" || receipt.action_kind === "bank_connect_reminder");
  const latestActivity = bankDeliveries[0];
  const latestEmail = bankDeliveries.find((receipt) => receipt.channel === "email");
  const laterUnsentActivity = latestActivity?.channel === "none" && latestEmail && new Date(latestActivity.created_at).getTime() > new Date(latestEmail.created_at).getTime();
  const isSuperAdmin = currentUser.data?.role === "super_admin";
  const canRunAi = isSuperAdmin || currentUser.data?.role === "loan_exec";
  const selectedProducts = banks?.selected_products ?? [];
  const availableProducts = banks?.available_products ?? [];
  const requestPolicyChange = (product: "assets" | "statements") => {
    if (!banks || !isSuperAdmin || updatePolicy.isPending) return;
    const next = {
      assets_enabled: product === "assets" ? !banks.assets_enabled : banks.assets_enabled,
      statements_enabled:
        product === "statements" ? !banks.statements_enabled : banks.statements_enabled,
    };
    if (!next.assets_enabled && !next.statements_enabled) return;
    setPolicyNote("");
    setPolicyChange(next);
  };
  return <><section className="verification-section bank-evidence-workspace">
    <header className="verification-section-head">
      <div><span className="lbl">Banking</span><h3>Business bank evidence</h3><Sub>AI-accepted uploaded statements and client-authorized Plaid data are alternative evidence sources. Staff only override exceptions.</Sub></div>
      <CellChip tone={state?.business_banking_complete ? "ok" : manualFailedCount || manualRejectedCount ? "bad" : manualAcceptedCount || manualPendingCount ? "acc" : "warn"}>{state?.business_banking_complete ? "Complete" : manualFailedCount ? "Analysis failed" : manualRejectedCount ? "Needs attention" : manualPendingCount ? "AI review in progress" : manualAcceptedCount ? `${manualMonths.length} of ${requiredMonths} months accepted` : manualUnassignedCount ? "Evidence needs mapping" : "Awaiting applicant"}</CellChip>
    </header>
    <div className="bank-evidence-stats"><div><span>Connected institutions</span><b className="num">{connected.length}</b></div><div><span>Evidence source</span><b>{hasManualEvidence ? connected.length ? "Plaid and uploads" : "Uploaded statements" : connected.length ? "Plaid" : "—"}</b></div><div><span>Accepted coverage</span><b className="num">{state?.bank_statement_months || manualMonths.length ? `${state?.bank_statement_months || manualMonths.length} / ${requiredMonths}` : manualPendingCount ? "Analyzing" : "—"}</b></div></div>
    <div className="plaid-product-policy">
      <div className="grow"><b>Plaid evidence products</b><Sub>Selected for this file. Existing evidence is retained when a product is disabled.</Sub></div>
      <div className="plaid-product-actions">
        {([[
          "assets",
          "Assets",
          banks?.assets_enabled ?? false,
        ], [
          "statements",
          "Statement PDFs",
          // The file's own setting; the deployment decides whether Plaid is asked.
          banks?.statements_preferred ?? banks?.statements_enabled ?? false,
        ]] as const).map(([product, label, checked]) => {
          const available = availableProducts.includes(product);
          const lastSelected = checked && selectedProducts.length === 1;
          // On for the file, not yet on the Plaid account: say so instead of
          // showing a switch that reads "off".
          if (product === "statements" && !available && banks?.statements_preferred) {
            return <CellChip key={product} tone="warn" title="This file wants statement PDFs; the Plaid account is not enabled for the Statements product yet.">Statement PDFs on · awaiting Plaid</CellChip>;
          }
          return isSuperAdmin ? <button
            key={product}
            type="button"
            role="switch"
            aria-checked={checked}
            className={cx("plaid-product-toggle", checked && "on")}
            disabled={!banks || !available || lastSelected || updatePolicy.isPending}
            title={!available ? `${label} is unavailable in this deployment` : lastSelected ? "At least one Plaid product must remain enabled" : `${checked ? "Disable" : "Enable"} ${label}`}
            onClick={() => requestPolicyChange(product)}
          ><span>{checked ? "On" : "Off"}</span>{label}</button> : <CellChip key={product} tone={checked ? "ok" : "mut"}>{label} {checked ? "on" : "off"}</CellChip>;
        })}
      </div>
    </div>
    {(banks?.connections_requiring_client_authorization ?? 0) > 0 ? <Callout tone="warn" icon={<Icon name="alert" size={16} />}><b>Client authorization required.</b> {banks?.connections_requiring_client_authorization} connected bank{banks?.connections_requiring_client_authorization === 1 ? "" : "s"} must approve the selected products from the secure room. No reminder is sent automatically.</Callout> : null}
    {needsClientBankRequest ? <div className="bank-request-toolbar">
      <div><b>{manualMonths.length ? `Request ${Math.max(0, requiredMonths - manualMonths.length)} missing statement month${requiredMonths - manualMonths.length === 1 ? "" : "s"}` : "Client bank request"}</b><Sub>{hasManualEvidence ? "Uploaded statements already count. Request only the missing periods; a Plaid connection also completes banking." : "Email the secure room: it opens on banking, where the client connects their bank through Plaid first or uploads statements. The PIN is shared separately."}</Sub></div>
      <div className="bank-request-actions"><Btn variant="pri" disabled={!authScope || invitePending} onClick={() => startRoomRequest("email")}><Icon name="send" size={14} />{latestEmail ? "Resend bank request" : "Send bank request"}</Btn><ActionIcon icon={secureLink ? "copy" : "link"} label={(secureLink ? "Copy room link" : "Create room link")} disabled={!authScope || invitePending} onClick={() => { if (!roomCurrent()) return; if (secureLink) void navigator.clipboard.writeText(secureLink); else startRoomRequest("none"); }} /></div>
    </div> : manualMonths.length >= requiredMonths ? <Callout tone="ok" icon={<Icon name="check" size={16} />}>Uploaded statements cover the required months. Only an authorized bank connection can provide automatic updates.</Callout> : null}
    {deliveryResult ? <div className="bank-delivery-result"><Callout tone={deliveryResult.overall_status === "success" ? "ok" : deliveryResult.overall_status === "created" ? "mut" : deliveryResult.overall_status === "partial" ? "warn" : "bad"} icon={<Icon name={deliveryResult.overall_status === "success" ? "check" : deliveryResult.overall_status === "created" ? "link" : "alert"} size={16} />}>{deliveryResult.overall_status === "created" ? "Room link created. No email or SMS was sent." : deliveryResult.deliveries.map((row) => row.detail).filter(Boolean).join(" ") || "The bank request was processed."}</Callout></div> : null}
    {visibleRoom?.error ? <Callout tone="bad">{visibleRoom.error}</Callout> : null}
    {(needsClientBankRequest || bankDeliveries.length) ? <div className="bank-delivery-strip" aria-live="polite">
      <span className={cx("bank-delivery-icon", latestEmail?.provider_accepted ? "accepted" : latestEmail ? "failed" : "idle")}><Icon name={latestEmail?.provider_accepted ? "check" : latestEmail ? "alert" : "mail"} size={15} /></span>
      <div><span className="lbl">Latest email</span>{deliveries.isLoading ? <b>Checking delivery history...</b> : latestEmail ? <><b>{latestEmail.provider_accepted ? "Accepted by email provider" : latestEmail.status === "failed" ? "Email delivery failed" : latestEmail.status}</b><Sub>{latestEmail.recipient_masked || "Recipient unavailable"} · {when(latestEmail.created_at)}. {latestEmail.provider_accepted ? "Provider acceptance confirms handoff, not inbox delivery." : latestEmail.detail || "No provider acceptance was recorded."}</Sub>{laterUnsentActivity ? <Sub>A room link was created later at {when(latestActivity.created_at)} without sending another message.</Sub> : null}</> : <><b>No email request recorded</b><Sub>Create or send the secure room when the client is ready.</Sub></>}</div>
      {latestEmail ? <CellChip tone={latestEmail.provider_accepted ? "ok" : "bad"}>{latestEmail.provider_accepted ? "Provider accepted" : latestEmail.status}</CellChip> : null}
    </div> : null}
    <div className="bank-workspace-tabs" role="tablist" aria-label="Business banking workspace"><button type="button" className={bankTab === "connections" ? "on" : undefined} onClick={() => setBankTab("connections")}>Connections</button><button type="button" className={bankTab === "statements" ? "on" : undefined} onClick={() => setBankTab("statements")}>Uploaded statements</button><button type="button" className={bankTab === "assets" ? "on" : undefined} onClick={() => setBankTab("assets")}>Asset reports</button></div>
    {bankTab === "connections" ? <div className="bank-connection-list">{connections.map(item => {
      const reconnect = requiresBankUpdate(item);
      const failed = item.status === "error" || item.error;
      const status = reconnect ? "Reconnect" : failed ? "Needs attention"
        : item.authorization_state === "client_authorization_required" ? "Authorization needed"
        : item.authorization_state === "fallback_required" ? "PDF fallback"
        : !item.auto_refresh ? "Paused" : item.authorization_state === "checking" ? "Checking" : item.status;
      return <div key={item.id} className="bank-connection-row">
        <span className="bank-connection-icon"><Icon name="building" size={17} /></span>
        <div className="grow" style={{ minWidth: 0, overflowWrap: "anywhere" }}>
          <div className="row" style={{ flexWrap: "wrap" }}><b>{item.institution_name || "Bank connection"}</b>
            {item.is_primary_operating ? <CellChip tone="acc">Primary operating</CellChip> : null}
            <CellChip tone={failed || reconnect ? "bad" : status === "active" ? "ok" : "warn"}>{status}</CellChip>
          </div>
          <Sub>{item.accounts_label || "Bank accounts"} · {item.statement_months.length ? `${item.statement_months.length} statement months` : "No statement months yet"}</Sub>
          <Sub>Last pull · {when(item.last_pulled_at)} · {item.auto_refresh
            ? item.next_refresh_at ? `Next refresh · ${when(item.next_refresh_at)}` : "No refresh scheduled"
            : "Automatic refresh off"}</Sub>
          {item.unavailable_products.includes("statements") && <Sub>Statement PDFs are unavailable from this institution. Ask for a bank PDF upload if needed.</Sub>}
          {item.pending_products.length > 0 && <Sub>Ask the client to authorize {item.pending_products.map(value => value === "assets" ? "Assets" : "Statement PDFs").join(" and ")} in the secure room.</Sub>}
          {item.update_mode_reason === "no_bank_accounts"
            ? <Sub>The report contained no bank accounts. Ask the client to select an eligible business account in the secure room.</Sub>
            : reconnect && <Sub>Ask the client to {item.update_mode_account_selection ? "review their accounts" : "repair or renew the connection"} in the secure room.</Sub>}
        </div>
      </div>;
    })}{!connections.length ? <div className="empty">{manualMonths.length >= requiredMonths ? "The uploads satisfy the evidence requirement. Plaid monitoring is optional." : "No bank connection has been authorized. The client completes this from their own device in the secure room."}</div> : null}</div> : null}
    {bankTab === "statements" ? <div className="bank-statements-workspace">
      <input ref={picker} type="file" hidden multiple accept=".pdf,.csv,.xlsx,.xls,.zip,image/*" onChange={(event) => void uploadFiles(Array.from(event.target.files ?? []))} />
      {showStatementUploader ? <button type="button" className={cx("bank-statement-dropzone", dragging && "dragging")} disabled={uploading || sourceKind !== "intake"} onClick={() => picker.current?.click()} onDragEnter={(event) => { event.preventDefault(); setDragging(true); }} onDragOver={(event) => event.preventDefault()} onDragLeave={() => setDragging(false)} onDrop={(event) => { event.preventDefault(); void uploadFiles(Array.from(event.dataTransfer.files)); }}><Icon name="upload" size={22} /><b>{uploading ? uploadState : "Drop bank statements here or click to browse"}</b><span>Files are stored in the primary bucket, extracted, and reviewed by AI for entity and statement-month coverage.</span></button> : null}
      {uploadState && !uploading ? <Callout tone="acc">{uploadState}</Callout> : null}
      {statementFiles.length ? <div className="bank-statement-file-list" aria-label="Uploaded bank statement evidence">{statementFiles.map((file) => {
        const coverage = evidenceCoverageLabel(file.coverage_contribution);
        const analysisLabel = evidenceAnalysisLabel(file.analysis_status, file.analysis_reason_code);
        const analysisDetail = file.analysis_detail || file.analysis_summary;
        const hasDecision = Boolean(file.ai_decision);
        const locked = lockedEvidencePresentation({ fileName: file.file_name, isPasswordProtected: file.is_password_protected, analysisStatus: file.analysis_status, analysisReasonCode: file.analysis_reason_code, analysisDetail: file.analysis_detail, decisionReasonCode: file.ai_reason_code, decisionExplanation: file.ai_explanation });
        return <article key={file.file_id} className={cx("evidence-workspace-file-row", locked && "password-protected", `decision-${file.ai_decision || file.analysis_status || "unassigned"}`)}>
          <span className={cx("evidence-file-icon", locked && "locked")}><Icon name={locked ? "lock" : "file"} size={16} aria-hidden="true" /></span>
          <div className="grow trunc">
            <b className="trunc">{file.file_name}</b>
            {locked ? <Sub><strong>{locked.title}</strong> · {locked.explanation} AI cannot establish statement coverage until an unlocked replacement is uploaded.</Sub> : hasDecision ? <Sub><strong>{evidenceReasonLabel(file.ai_reason_code, file.ai_decision)}</strong>{file.ai_explanation ? ` · ${file.ai_explanation}` : " · Decision explanation not available"}{coverage ? ` · Coverage: ${coverage}` : ""} · {evidenceActorLabel(file.decision_actor)}{file.ai_confidence ? ` (${file.ai_confidence} confidence)` : ""}</Sub> : <Sub><strong>{analysisLabel}</strong>{analysisDetail ? ` · ${analysisDetail}` : ""}{coverage ? ` · Detected periods: ${coverage}` : ""} · Not assigned to the bank-statement requirement</Sub>}
          </div>
          {locked ? <LockedEvidenceBadge presentation={locked} /> : <CellChip tone={hasDecision ? evidenceDecisionTone(file.ai_decision) : file.analysis_status === "failed" ? "bad" : file.analysis_status === "skipped" ? "warn" : file.analysis_status === "completed" ? "acc" : "mut"}>{hasDecision ? evidenceDecisionLabel(file.ai_decision, file.decision_actor) : analysisLabel}</CellChip>}
          {!locked ? <EvidenceIdentityWarning reasonCode={file.ai_reason_code} decision={file.ai_decision} /> : null}
          {locked ? <UnlockedCopyRequestControl request={file.unlocked_copy_request} busy={unlockedCopyRequestingFileId === file.file_id} onRequest={onRequestUnlockedCopy ? (retryFailed) => onRequestUnlockedCopy(file.file_id, file.file_name, retryFailed, false) : undefined} onCopyRoomLink={onRequestUnlockedCopy ? () => onRequestUnlockedCopy(file.file_id, file.file_name, false, true) : undefined} /> : null}
          <ActionIcon icon="eye" label={`Preview ${file.file_name}`} onClick={() => previewStatement(file.file_id)} />
        </article>;
      })}</div> : null}
      {manualMonths.length ? <><div className="bank-coverage-chips">{manualMonths.map((month) => <CellChip key={month} tone="ok">{month}</CellChip>)}</div><Sub>{manualMonths.length} of {requiredMonths} distinct statement months accepted after evidence review.</Sub></> : hasManualEvidence ? <div className="empty">{manualPendingCount ? `AI is analyzing ${manualPendingCount} statement file${manualPendingCount === 1 ? "" : "s"} for entity and period coverage.` : "Statement evidence is present, but no accepted month could be established."}</div> : <div className="empty">No uploaded statement periods have been identified.</div>}
      {manualRejectedCount ? <Callout tone="bad">{manualRejectedCount} uploaded statement file{manualRejectedCount === 1 ? " needs" : "s need"} attention. Preview each file above to inspect its decision and rationale.</Callout> : null}
      {manualFailedCount ? <Callout tone="bad">AI analysis failed for {manualFailedCount} statement file{manualFailedCount === 1 ? "" : "s"}. Preview the file to inspect the failure; failed files do not advance coverage.</Callout> : null}
      {manualUnassignedCount ? <Callout tone="warn">{manualUnassignedCount} bank statement file{manualUnassignedCount === 1 ? " was" : "s were"} analyzed but not mapped to the bank-statement requirement. Preview the file{manualUnassignedCount === 1 ? "" : "s"} above, then assign the evidence before relying on its coverage.</Callout> : null}
      {hasManualEvidence && !state?.business_banking_complete && !banks?.manual_override ? <div className="manual-bank-override"><Input value={overrideReason} onChange={(event) => setOverrideReason(event.target.value)} placeholder="Emergency override reason for incomplete AI-accepted coverage" /><Btn variant="pri" disabled={overrideReason.trim().length < 8 || override.isPending} onClick={() => override.mutate()}><Icon name="check" size={14} />Override coverage</Btn></div> : null}
      {banks?.manual_override ? <Callout tone="acc" icon={<Icon name="check" size={16} />}>Bank evidence was completed by a reviewed staff override. {banks.manual_override_reason}</Callout> : null}
    </div> : null}
    {bankTab === "assets" ? <div className="bank-assets-workspace">
      {banks?.assets_enabled ? <div className="manual-bank-override">
        <div className="grow"><b>Plaid Asset Report</b><Sub>A 210-day report requires an active connection and client authorization for Assets. Manual refresh may be billable.</Sub></div>
        {assetReview ? <>
          <Btn variant="pri" disabled={!canRequestReport || createAssetReport.isPending} onClick={() => createAssetReport.mutate()}>{createAssetReport.isPending ? "Requesting..." : "Confirm 210-day report"}</Btn>
          <Btn onClick={() => setAssetReview(false)}>Cancel</Btn>
        </> : <ActionIcon icon="refresh" label="Refresh report" disabled={!canRequestReport} onClick={() => setAssetReview(true)} />}
      </div> : <Callout tone="mut">Plaid Assets is disabled for this file.</Callout>}
      {reports.map(report => {
        const status = assetReportStatus(report.status === "ingested" && report.error ? "ingest_error" : report.status);
        return <div key={report.id} className="bank-connection-row">
          <span className="bank-connection-icon"><Icon name="file" size={17} /></span>
          <div className="grow"><b>Asset Report · {report.days_requested} days</b><Sub>Requested {when(report.created_at)}{report.error ? ` · ${report.error}` : ""}</Sub></div>
          <CellChip tone={status.tone}>{status.label}</CellChip>
        </div>;
      })}
    </div> : null}
    {error ? <Callout tone="bad" icon={<Icon name="alert" size={16} />}>{error}</Callout> : null}
  </section>
  {selectedStatementFile && selectedStatementReviewFile ? <BucketFileReviewPanel
    title="Business bank evidence"
    files={statementReviewFiles}
    activeFileId={selectedStatementFile.file_id}
    onSelectFile={(fileId) => { if (!identityPending) previewStatement(fileId); }}
    reviewKey={`${profileId}:${selectedStatementFile.file_id}:${selectedStatementHash ?? ""}`}
    loadReview={loadStatementReview}
    annotationsEnabled={false}
    onClose={() => { if (!identityPending) setSelectedStatementFileId(null); }}
    reviewContext={<div className="grid g8" style={{ flex: "1 1 100%", minWidth: 0 }}>{!selectedLockedEvidence ? <BusinessNameDecision showMatched reasonCode={selectedStatementFile.ai_reason_code} decision={selectedStatementFile.ai_decision} fileName={selectedStatementFile.file_name} review={{ profileId, fileId: selectedStatementFile.file_id, expectedContentHash: selectedStatementHash, requirePreviewBinding: true, canEdit: currentUser.data?.role === "super_admin" || currentUser.data?.role === "loan_exec", initialRecord: selectedStatementFile.identity_association, onSaved: onRefresh, onPending: setIdentityPending, externallyBusy: identityPending }} /> : null}{selectedLockedEvidence ? <Callout tone="warn" icon={<Icon name="lock" size={16} aria-hidden="true" />}><div className="grid g4"><b>{selectedLockedEvidence.title}</b><span>{selectedLockedEvidence.explanation} AI cannot establish statement coverage.</span><small>This file cannot contribute bank-statement coverage until an unlocked replacement is uploaded.</small></div></Callout> : selectedStatementFile.ai_decision ? <Callout tone={evidenceDecisionTone(selectedStatementFile.ai_decision)}><div className="grid g4"><b>{evidenceReasonLabel(selectedStatementFile.ai_reason_code, selectedStatementFile.ai_decision)}</b><span>{selectedStatementFile.ai_explanation || "Decision explanation not available."}</span>{evidenceCoverageLabel(selectedStatementFile.coverage_contribution) ? <small>Coverage: {evidenceCoverageLabel(selectedStatementFile.coverage_contribution)}</small> : null}<small>{evidenceActorLabel(selectedStatementFile.decision_actor)}{selectedStatementFile.ai_confidence ? ` · ${selectedStatementFile.ai_confidence} confidence` : ""}{selectedStatementFile.verified ? " · Verified" : ""}</small></div></Callout> : <Callout tone={selectedStatementFile.analysis_status === "failed" ? "bad" : selectedStatementFile.analysis_status === "skipped" ? "warn" : "mut"}><div className="grid g4"><b>{evidenceAnalysisLabel(selectedStatementFile.analysis_status, selectedStatementFile.analysis_reason_code)}</b><span>{selectedStatementFile.analysis_detail || selectedStatementFile.analysis_summary || "This bank-like file has not been assigned to the bank-statement requirement."}</span>{selectedStatementFile.analysis_classification ? <small>Classification: {selectedStatementFile.analysis_classification.replaceAll("_", " ")}{selectedStatementFile.analysis_confidence ? ` · ${selectedStatementFile.analysis_confidence} confidence` : ""}</small> : null}</div></Callout>}</div>}
    lockedFileGuidance={<Sub>AI review can resume after the client uploads an unlocked replacement. The original remains in Evidence for the audit trail.</Sub>}
    lockedFileActions={<UnlockedCopyRequestControl request={selectedStatementFile.unlocked_copy_request} busy={unlockedCopyRequestingFileId === selectedStatementFile.file_id} onRequest={onRequestUnlockedCopy ? (retryFailed) => onRequestUnlockedCopy(selectedStatementFile.file_id, selectedStatementFile.file_name, retryFailed, false) : undefined} onCopyRoomLink={onRequestUnlockedCopy ? () => onRequestUnlockedCopy(selectedStatementFile.file_id, selectedStatementFile.file_name, false, true) : undefined} />}
    headerActions={<>{!selectedLockedEvidence ? <EvidenceIdentityWarning reasonCode={selectedStatementFile.ai_reason_code} decision={selectedStatementFile.ai_decision} /> : null}{selectedLockedEvidence ? <LockedEvidenceBadge presentation={selectedLockedEvidence} /> : <CellChip tone={selectedStatementFile.ai_decision ? evidenceDecisionTone(selectedStatementFile.ai_decision) : selectedStatementFile.analysis_status === "failed" ? "bad" : selectedStatementFile.analysis_status === "skipped" ? "warn" : "mut"}>{selectedStatementFile.ai_decision ? evidenceDecisionLabel(selectedStatementFile.ai_decision, selectedStatementFile.decision_actor) : evidenceAnalysisLabel(selectedStatementFile.analysis_status, selectedStatementFile.analysis_reason_code)}</CellChip>}{!selectedLockedEvidence && canRunAi && (selectedStatementFile.ai_decision === "failed" || selectedStatementFile.analysis_status === "failed") ? <Btn disabled={retryAnalysis.isPending} onClick={() => retryAnalysis.mutate(selectedStatementFile.file_id)}><Icon name="refresh" size={14} />{retryAnalysis.isPending ? "Retrying..." : "Retry AI"}</Btn> : null}</>}
  /> : null}
  <ConfirmDialog
    open={Boolean(policyChange)}
    onClose={() => { if (!updatePolicy.isPending) setPolicyChange(null); }}
    title="Confirm Plaid products for this file"
    confirmLabel="Confirm products"
    busy={updatePolicy.isPending}
    reversible
    onConfirm={() => { if (policyChange) updatePolicy.mutate(policyChange); }}
    body={policyChange ? <div className="grid">
      <p>This file will collect <b>{policyChange.assets_enabled && policyChange.statements_enabled ? "Plaid Assets and bank-produced Statement PDFs" : policyChange.assets_enabled ? "Plaid Assets" : "bank-produced Statement PDFs"}</b>.</p>
      <p>{connected.length ? `${connected.length} connected bank${connected.length === 1 ? "" : "s"} will be checked. Newly enabled products require renewed client consent and may require Plaid Link authorization.` : "These products will be requested when the client connects a bank."} Previously collected evidence remains attached. Enabling Assets can create a billable report.</p>
      <Input value={policyNote} onChange={(event) => setPolicyNote(event.target.value)} placeholder="Audit note (optional)" />
    </div> : null}
  /></>;
}
