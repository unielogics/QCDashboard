"use client";

import { useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Btn, Callout, CellChip, Input, Panel } from "@/components/ds";
import { Drawer } from "@/components/ds/Drawer";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { ApiError } from "@/lib/api";
import { Role } from "@/lib/enums.generated";
import { isCompleteProductionBusiness, isMiddeskProductionRead, isMiddeskProductionRun, type MiddeskProductionBusiness,
  type MiddeskProductionRead, type MiddeskProductionRun } from "@/lib/middeskProduction";
import { MiddeskFindings } from "./MiddeskFindings";
import { MiddeskReportPreview } from "./MiddeskReportPreview";
import { MiddeskSandboxResearch } from "./MiddeskSandboxResearch";
import styles from "./MiddeskProductionResearch.module.css";

type Props = { profileId: string | null; fallback?: (notice: ReactNode) => ReactNode };
type BusinessAddress = MiddeskProductionBusiness["address"];
type Review = { business: MiddeskProductionBusiness; manualAddress: boolean };

const blankAddress: BusinessAddress = { address_line1: "", city: "", state: "", postal_code: "" };
const addressInputs: Array<{ field: keyof BusinessAddress; label: string; maxLength: number }> = [
  { field: "address_line1", label: "Business street address", maxLength: 255 },
  { field: "city", label: "City", maxLength: 180 },
  { field: "state", label: "State", maxLength: 2 },
  { field: "postal_code", label: "ZIP code", maxLength: 10 },
];

function reviewedBusiness(review: Review | null): MiddeskProductionBusiness | null {
  if (!review) return null;
  if (!review.manualAddress) return review.business;
  const saved = review.business.address;
  const address = {
    address_line1: saved.address_line1.trim(),
    city: saved.city.trim(),
    state: saved.state.trim().toUpperCase(),
    postal_code: saved.postal_code.trim(),
  };
  const controlCharacters = /[\u0000-\u001f\u007f]/u;
  if (!address.address_line1 || !address.city || controlCharacters.test(address.address_line1) || controlCharacters.test(address.city)
    || !/^[A-Z]{2}$/.test(address.state) || !/^\d{5}(?:-\d{4})?$/.test(address.postal_code)) return null;
  return { legal_name: review.business.legal_name, address };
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

export function MiddeskResearch({ profileId, fallback }: Props) {
  const viewer = useCurrentUser();
  const allowed = viewer.data?.role === Role.SUPER_ADMIN || viewer.data?.role === Role.LOAN_EXEC;
  if (!profileId || !viewer.authReady || !viewer.authScope || viewer.isPending || viewer.isError || !allowed) {
    return <MiddeskSandboxResearch profileId={profileId} fallback={fallback} />;
  }
  return <ScopedProductionResearch key={`${viewer.authScope}:${profileId}`} profileId={profileId}
    authScope={viewer.authScope} fallback={fallback} />;
}

function ScopedProductionResearch({ profileId, authScope, fallback }: Props & { profileId: string; authScope: string }) {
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
  const [error, setError] = useState<string | null>(null);
  const busyRef = useRef(false);
  const request = useRef<{ business: MiddeskProductionBusiness; id: string } | null>(null);
  const run = capability.data?.run;
  const business = capability.data?.business;
  const legalName = business?.legal_name?.trim();
  const completeBusiness = business && isCompleteProductionBusiness(business) ? {
    legal_name: business.legal_name,
    address: {
      address_line1: business.address.address_line1,
      city: business.address.city,
      state: business.address.state,
      postal_code: business.address.postal_code,
    },
  } : null;
  const canReview = capability.data?.enabled === true && !capability.isError && Boolean(legalName) && !run;
  const reviewPayload = reviewedBusiness(review);
  const canRefresh = capability.data?.enabled === true && !capability.isError && Boolean(
    run && ["pending", "complete", "needs_review"].includes(run.status),
  );

  function updateRun(newRun: MiddeskProductionRun) {
    client.setQueryData<MiddeskProductionRead>(queryKey, current => current && { ...current, business: null, run: newRun });
  }

  function openReview() {
    if (!canReview || !legalName) return;
    const lastBusiness = request.current?.business;
    const address = lastBusiness?.legal_name === legalName ? lastBusiness.address : blankAddress;
    setError(null);
    setReview({
      manualAddress: !completeBusiness,
      business: completeBusiness ?? { legal_name: legalName, address },
    });
  }

  async function submitReview() {
    if (busyRef.current || !review || !reviewPayload || !canReview) return;
    const sourceStillMatches = reviewPayload.legal_name === legalName && (review.manualAddress
      ? completeBusiness === null : JSON.stringify(reviewPayload) === JSON.stringify(completeBusiness));
    if (!sourceStillMatches) {
      setReview(null);
      setError("The saved business details changed. Review the current file before confirming.");
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError(null);
    setReview(null);
    if (!request.current || JSON.stringify(request.current.business) !== JSON.stringify(reviewPayload)) {
      request.current = { business: reviewPayload, id: crypto.randomUUID() };
    }
    try {
      await client.cancelQueries({ queryKey, exact: true });
      const result = await api<unknown>(path + "/runs", {
        method: "POST",
        retryDelaysMs: [],
        body: JSON.stringify({ request_id: request.current.id, confirmed: true, business: reviewPayload }),
      });
      if (!isMiddeskProductionRun(result)) throw new Error("Invalid Middesk production run");
      updateRun(result);
    } catch (failure) {
      const latest = await capability.refetch();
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
    : "Save the legal business name on the file to start verification.";
  const hasResult = run && (run.status === "complete" || run.status === "needs_review");

  return <Panel title="Extended Research" sub="Business verification for underwriting."
    actions={<CellChip tone="acc">Live · Middesk Verify</CellChip>}>
    <section className={styles.workspace} aria-label="Live Middesk verification" aria-busy={busy}>
      {!capability.data.enabled || (!run && !legalName) ? <p role="status" className="sub">{unavailable}</p> : null}
      <div className={styles.actions}>
        {canReview ? <Btn variant="pri" disabled={busy} onClick={openReview}>
          Review business verification
        </Btn> : null}
        {canRefresh ? <Btn disabled={busy} onClick={() => { void refreshRun(); }}>Refresh report status</Btn> : null}
        {(!run && error) || run?.status === "submitting" ? <Btn disabled={busy} onClick={() => { void capability.refetch(); }}>Check saved status</Btn> : null}
      </div>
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
      sub={review.manualAddress ? "Enter the verified business address for this request." : "Confirm the saved business details to send to Middesk."}
      footer={<>
        <Btn type="button" onClick={() => setReview(null)}>Cancel</Btn>
        <Btn type="button" variant="pri" disabled={!canReview || !reviewPayload || busy} onClick={() => { void submitReview(); }}>Confirm and run</Btn>
      </>}>
      <dl className={styles.fields}>
        <div><dt className="lbl">Legal business name</dt><dd>{review.business.legal_name}</dd></div>
        {!review.manualAddress ? <div><dt className="lbl">Business address</dt><dd>{review.business.address.address_line1}<br />
          {review.business.address.city}, {review.business.address.state} {review.business.address.postal_code}
        </dd></div> : null}
      </dl>
      {review.manualAddress ? <div className={styles.fields} role="group" aria-label="Business address">
        {addressInputs.map(({ field, label, maxLength }) => <label key={field}>
          <span className="lbl">{label}</span>
          <Input required maxLength={maxLength} value={review.business.address[field]}
            onChange={event => {
              const value = field === "state" ? event.target.value.toUpperCase() : event.target.value;
              setReview(current => current && { ...current, business: {
                ...current.business, address: { ...current.business.address, [field]: value },
              } });
            }} />
        </label>)}
        {!reviewPayload ? <p className="sub">Enter the street, city, two-letter state and ZIP code.</p> : null}
      </div> : null}
      <Callout tone="acc">{review.manualAddress
        ? "Confirm and run sends the name and address to Middesk for live verification. The address is used for this research order."
        : "Confirm and run sends the name and address above to Middesk for a live business verification."}</Callout>
    </Drawer> : null}
  </Panel>;
}
