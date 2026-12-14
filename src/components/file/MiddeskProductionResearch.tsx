"use client";

import { useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Btn, Callout, CellChip, Input, Panel } from "@/components/ds";
import { Drawer } from "@/components/ds/Drawer";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { ApiError } from "@/lib/api";
import { businessProfileFieldProblem } from "@/lib/businessProfile";
import { Role } from "@/lib/enums.generated";
import { isCompleteProductionAddress, isMiddeskProductionRead, isMiddeskProductionRun, type MiddeskProductionBusiness,
  type MiddeskProductionRead, type MiddeskProductionRun } from "@/lib/middeskProduction";
import { MiddeskFindings } from "./MiddeskFindings";
import { MiddeskReportPreview } from "./MiddeskReportPreview";
import { MiddeskSandboxResearch } from "./MiddeskSandboxResearch";
import styles from "./MiddeskProductionResearch.module.css";

type Props = {
  profileId: string | null;
  fallback?: (notice: ReactNode) => ReactNode;
  onBusinessDetailsSaved?: () => void;
};
type BusinessAddress = MiddeskProductionBusiness["address"];
type Review = {
  business: MiddeskProductionBusiness;
  manualName: boolean;
  manualAddress: boolean;
  identityRevision: string | null;
};

const blankAddress: BusinessAddress = { address_line1: "", city: "", state: "", postal_code: "" };
const addressInputs: Array<{ field: keyof BusinessAddress; label: string; maxLength: number }> = [
  { field: "address_line1", label: "Business street address", maxLength: 255 },
  { field: "city", label: "City", maxLength: 120 },
  { field: "state", label: "State", maxLength: 2 },
  { field: "postal_code", label: "ZIP code", maxLength: 10 },
];

function reviewedBusiness(review: Review | null): MiddeskProductionBusiness | null {
  if (!review) return null;
  const legalName = review.business.legal_name.trim();
  const controlCharacters = /[\u0000-\u001f\u007f]/u;
  if (!legalName || legalName.length > 180 || controlCharacters.test(legalName)) return null;
  if (!review.manualAddress) return { ...review.business, legal_name: legalName };
  const saved = review.business.address;
  const address = {
    address_line1: saved.address_line1.trim(),
    city: saved.city.trim(),
    state: saved.state.trim().toUpperCase(),
    postal_code: saved.postal_code.trim(),
  };
  if (controlCharacters.test(address.address_line1) || controlCharacters.test(address.city)
    || businessProfileFieldProblem("street", address.address_line1) || businessProfileFieldProblem("city", address.city)
    || businessProfileFieldProblem("state", address.state) || businessProfileFieldProblem("zip", address.postal_code)) return null;
  return { legal_name: legalName, address };
}

const statusLabels: Record<MiddeskProductionRun["status"], string> = {
  submitting: "Submitting",
  pending: "Pending",
  complete: "Complete",
  needs_review: "Needs review",
  failed: "Failed",
  submission_unconfirmed: "Submission unconfirmed",
};

const findingStatus = { match: "passed", review: "needs_review", no_match: "mismatch" } as const;

export function MiddeskResearch({ profileId, fallback, onBusinessDetailsSaved }: Props) {
  const viewer = useCurrentUser();
  const allowed = viewer.data?.role === Role.SUPER_ADMIN || viewer.data?.role === Role.LOAN_EXEC;
  if (!profileId || !viewer.authReady || !viewer.authScope || viewer.isPending || viewer.isError || !allowed) {
    return <MiddeskSandboxResearch profileId={profileId} fallback={fallback} />;
  }
  return <ScopedProductionResearch key={`${viewer.authScope}:${profileId}`} profileId={profileId}
    authScope={viewer.authScope} fallback={fallback} onBusinessDetailsSaved={onBusinessDetailsSaved}
    canEnterLegalName={viewer.data?.role === Role.SUPER_ADMIN} />;
}

function ScopedProductionResearch({ profileId, authScope, fallback, onBusinessDetailsSaved, canEnterLegalName }:
  Props & { profileId: string; authScope: string; canEnterLegalName: boolean }) {
  const api = useAuthedApi();
  const client = useQueryClient();
  const path = `/application-profiles/${encodeURIComponent(profileId)}/middesk/production`;
  const queryKey = ["middesk-production", authScope, profileId];
  const capability = useQuery({
    queryKey,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const result = await api<unknown>(path, { signal });
      if (!isMiddeskProductionRead(result)) throw new Error("Invalid Middesk production response");
      return result;
    },
  });

  const [review, setReview] = useState<Review | null>(null);
  const [busy, setBusy] = useState(false);
  const [detailsSaved, setDetailsSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busyRef = useRef(false);
  const request = useRef<{ business: MiddeskProductionBusiness; identityRevision: string | null; id: string } | null>(null);
  const run = capability.data?.run;
  const business = capability.data?.business;
  const legalName = business?.legal_name?.trim();
  const savedAddress = business?.address_defaults;
  const identityRevision = capability.data?.identity_revision ?? null;
  const storedAddress = business?.address;
  const completeAddress = isCompleteProductionAddress(storedAddress) ? {
    address_line1: storedAddress.address_line1,
    city: storedAddress.city,
    state: storedAddress.state,
    postal_code: storedAddress.postal_code,
  } : null;
  const canReview = capability.data?.enabled === true && !capability.isError && Boolean(business)
    && (Boolean(legalName) || canEnterLegalName) && !run;
  const reviewPayload = reviewedBusiness(review);
  const canRefresh = capability.data?.enabled === true && !capability.isError && Boolean(
    run && ["pending", "complete", "needs_review"].includes(run.status),
  );

  function updateRun(newRun: MiddeskProductionRun) {
    client.setQueryData<MiddeskProductionRead>(queryKey, current => current && { ...current, business: null, run: newRun });
  }

  function openReview() {
    if (!canReview) return;
    const previous = request.current;
    const lastBusiness = previous && previous.identityRevision === identityRevision ? previous.business : null;
    const enteredAddress = lastBusiness?.address ?? blankAddress;
    const address = {
      address_line1: savedAddress?.address_line1 || enteredAddress.address_line1,
      city: savedAddress?.city || enteredAddress.city,
      state: savedAddress?.state || enteredAddress.state,
      postal_code: savedAddress?.postal_code || enteredAddress.postal_code,
    };
    setError(null);
    setReview({
      manualName: !legalName,
      manualAddress: !completeAddress,
      identityRevision,
      business: { legal_name: legalName ?? lastBusiness?.legal_name ?? "", address: completeAddress ?? address },
    });
  }

  async function submitReview() {
    if (busyRef.current || !review || !reviewPayload || !canReview) return;
    const sourceStillMatches = review.identityRevision === identityRevision
      && (review.manualName ? !legalName : reviewPayload.legal_name === legalName)
      && (review.manualAddress
        ? completeAddress === null && addressInputs.every(({ field }) =>
          !savedAddress?.[field] || savedAddress[field] === reviewPayload.address[field])
        : JSON.stringify(reviewPayload.address) === JSON.stringify(completeAddress));
    if (!sourceStillMatches) {
      setReview(null);
      setError("The saved business details changed. Review the current file before confirming.");
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError(null);
    setReview(null);
    if (!request.current || request.current.identityRevision !== review.identityRevision
      || JSON.stringify(request.current.business) !== JSON.stringify(reviewPayload)) {
      request.current = { business: reviewPayload, identityRevision: review.identityRevision, id: crypto.randomUUID() };
    }
    try {
      await client.cancelQueries({ queryKey, exact: true });
      const result = await api<unknown>(path + "/runs", {
        method: "POST",
        retryDelaysMs: [],
        body: JSON.stringify({
          request_id: request.current.id,
          confirmed: true,
          business: reviewPayload,
          ...(review.identityRevision ? { identity_revision: review.identityRevision } : {}),
        }),
      });
      if (!isMiddeskProductionRun(result)) throw new Error("Invalid Middesk production run");
      updateRun(result);
      if (result.business_address_saved || result.business_name_saved) {
        setDetailsSaved(true);
        onBusinessDetailsSaved?.();
      }
    } catch (failure) {
      const latest = await capability.refetch();
      if (latest.data?.run && (review.manualName || review.manualAddress)) onBusinessDetailsSaved?.();
      if (!latest.data?.run) {
        setError(failure instanceof ApiError && failure.status === 409
          ? "The saved business details changed. Review the current file before confirming."
          : "The submission could not be confirmed. Reload the saved research status before trying again.");
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function refreshRun() {
    if (busyRef.current || !run || !canRefresh) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      await client.cancelQueries({ queryKey, exact: true });
      const result = await api<unknown>(path + "/runs/" + encodeURIComponent(run.id) + "/refresh", {
        method: "POST", retryDelaysMs: [],
      });
      if (!isMiddeskProductionRun(result) || result.id !== run.id) throw new Error("Invalid refreshed Middesk run");
      updateRun(result);
    } catch {
      setError("The report status could not be refreshed. The saved result is shown below.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  if (capability.data?.block_reason === "pilot_file_required" ||
    (capability.error instanceof ApiError && capability.error.status === 404)) {
    return <MiddeskSandboxResearch profileId={profileId} fallback={fallback}
      unavailableMessage="Extended Research is unavailable for this file. Live Middesk verification is available on enabled files." />;
  }
  if (capability.isPending && capability.fetchStatus !== "paused") return null;
  if (capability.isError || !capability.data) {
    const denied = capability.error instanceof ApiError && [401, 403].includes(capability.error.status);
    const notice = denied
      ? <p role="status" className="sub">You do not have permission to use Extended Research on this file.</p>
      : <div className={styles.workspace}>
        <p role="status" className="sub">Extended Research availability could not be checked.</p>
        <div><Btn onClick={() => { void capability.refetch(); }}>Check status</Btn></div>
      </div>;
    return fallback ? fallback(notice) : <Panel title="Extended Research">{notice}</Panel>;
  }

  const unavailable = capability.data.block_reason === "production_disabled" || capability.data.block_reason === "credential_required"
    ? "Live Middesk verification is unavailable. Check the provider configuration."
    : canEnterLegalName ? "Save the legal business name on the file to start verification."
      : "Ask a Super Admin to save the legal business name on this file to start verification.";
  const hasResult = run && (run.status === "complete" || run.status === "needs_review");

  return <Panel title="Extended Research" sub="Business verification for underwriting."
    actions={<CellChip tone="acc">Live · Middesk Verify</CellChip>}>
    <section className={styles.workspace} aria-label="Live Middesk verification" aria-busy={busy}>
      {!run && !canReview ? <p role="status" className="sub">{unavailable}</p> : null}
      <div className={styles.actions}>
        {canReview ? <Btn variant="pri" disabled={busy} onClick={openReview}>
          Review business verification
        </Btn> : null}
        {canRefresh ? <Btn disabled={busy} onClick={() => { void refreshRun(); }}>Refresh report status</Btn> : null}
        {(!run && error) || run?.status === "submitting" ? <Btn disabled={busy} onClick={() => { void capability.refetch(); }}>Check saved status</Btn> : null}
      </div>
      {detailsSaved ? <p role="status" className="sub">Business details saved on this file.</p> : null}
      {busy ? <p role="status" className="sub">Updating research status…</p> : null}
      {error ? <p role="alert" className={styles.error}>{error}</p> : null}
      {run ? <div className={styles.receipt}>
        <div><CellChip tone={run.status === "needs_review" || run.status === "failed" || run.status === "submission_unconfirmed" ? "warn" : "acc"}>
          {statusLabels[run.status]}
        </CellChip></div>
        {run.status === "submission_unconfirmed" ? <p role="status" className="sub">
          Middesk did not confirm receipt of the order. Contact an administrator to reconcile it before any new submission.
        </p> : null}
        {run.status === "pending" || run.status === "submitting" ?
          <p role="status" className="sub">The verification is in progress. Check the report status when it is ready.</p> : null}
        {run.status === "failed" ? <p role="status" className="sub">Middesk could not complete the verification. Contact an administrator to review this run.</p> : null}
        {hasResult ? <MiddeskFindings findings={run.findings.map(finding => ({
          key: finding.category, label: finding.label, status: findingStatus[finding.status],
        }))} /> : null}
        {hasResult && run.report_available ? <MiddeskReportPreview profileId={profileId} runId={run.id} production /> : null}
      </div> : null}
    </section>
    {review ? <Drawer open width="md" onClose={() => setReview(null)} title="Review business verification"
      sub={review.manualName || review.manualAddress ? "Complete the business details for this file." : "Confirm the saved business details to send to Middesk."}
      footer={<>
        <Btn type="button" onClick={() => setReview(null)}>Cancel</Btn>
        <Btn type="button" variant="pri" disabled={!canReview || !reviewPayload || busy} onClick={() => { void submitReview(); }}>Confirm and run</Btn>
      </>}>
      <dl className={styles.fields}>
        {!review.manualName ? <div><dt className="lbl">Legal business name</dt><dd>{review.business.legal_name}</dd></div> : null}
        {!review.manualAddress ? <div><dt className="lbl">Business address</dt><dd>{review.business.address.address_line1}<br />
          {review.business.address.city}, {review.business.address.state} {review.business.address.postal_code}
        </dd></div> : null}
      </dl>
      {review.manualName ? <div className={styles.fields}>
        <label><span className="lbl">Legal business name</span>
          <Input required maxLength={180} value={review.business.legal_name}
            onChange={event => {
              const legalName = event.target.value;
              setReview(current => current && { ...current, business: { ...current.business, legal_name: legalName } });
            }} />
        </label>
      </div> : null}
      {review.manualAddress ? <div className={styles.fields} role="group" aria-label="Business address">
        {addressInputs.map(({ field, label, maxLength }) => <label key={field}>
          <span className="lbl">{label}</span>
          <Input required readOnly={Boolean(savedAddress?.[field])} maxLength={maxLength} value={review.business.address[field]}
            onChange={event => {
              const value = field === "state" ? event.target.value.toUpperCase() : event.target.value;
              setReview(current => current && { ...current, business: {
                ...current.business, address: { ...current.business.address, [field]: value },
              } });
            }} />
        </label>)}
      </div> : null}
      <Callout tone="acc">{review.manualName || review.manualAddress
        ? "Confirm and run saves the completed business details on this file and sends the name and address to Middesk for verification."
        : "Confirm and run sends the name and address above to Middesk for a live business verification."}</Callout>
    </Drawer> : null}
  </Panel>;
}
