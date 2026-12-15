"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Btn, BtnLink, Callout, CellChip, Input, Panel } from "@/components/ds";
import { Drawer } from "@/components/ds/Drawer";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { ApiError } from "@/lib/api";
import { businessProfileFieldProblem, readWebsite } from "@/lib/businessProfile";
import { Role } from "@/lib/enums.generated";
import {
  isCompleteProductionAddress, isMiddeskProductionDetails, isMiddeskProductionRead, isMiddeskProductionRun,
  isMiddeskProductionUcc, isMiddeskProductList, isMiddeskProductSelection, middeskProductKeys,
  type MiddeskProductKey, type MiddeskProductionBusiness, type MiddeskProductionRead, type MiddeskProductionRun,
} from "@/lib/middeskProduction";
import { MiddeskSyncStatus, hasActiveSync } from "./MiddeskSyncStatus";
import { MiddeskReadiness, type SaveBusiness } from "./MiddeskReadiness";
import { MiddeskReportCockpit } from "./MiddeskReportCockpit";
import { MiddeskOrderOptions, MiddeskOrderSummary, MiddeskProductResults } from "./MiddeskOrderOptions";
import { hasProviderEvidence, MiddeskProductionEvidence, MiddeskUccResults } from "./MiddeskProductionEvidence";
import { useUccTracking } from "./UccTracking";
import { MiddeskReportPreview } from "./MiddeskReportPreview";
import { MiddeskSandboxResearch } from "./MiddeskSandboxResearch";
import styles from "./MiddeskProductionResearch.module.css";

type Props = {
  profileId: string | null;
  intakeId?: string;
  onSaveBusiness?: SaveBusiness;
  onEditContact?: () => void;
  fallback?: (notice: ReactNode) => ReactNode;
  onBusinessDetailsSaved?: () => void;
};
type BusinessAddress = MiddeskProductionBusiness["address"];
type Review = {
  business: MiddeskProductionBusiness;
  products: MiddeskProductKey[];
  manualName: boolean;
  manualAddress: boolean;
  identityRevision: string | null;
};
type SearchReview = {
  runId: string;
  businessId?: string | null;
  businessName?: string | null;
  savedWebsite?: string;
  legacy: boolean;
  products: MiddeskProductKey[];
  website?: string;
};

function reviewedWebsite(input: string): string | null {
  const raw = input.trim();
  if (!/^(?:https:\/\/)?[a-z0-9.-]+\/?$/i.test(raw)) return null;
  const site = readWebsite(raw);
  if (site.kind !== "site" || site.website.length > 255
    || /\.(local|localhost|internal|invalid|home|test|example)$/.test(site.website)) return null;
  return site.website;
}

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

const findingStatus = { match: "passed", review: "needs_review", no_match: "mismatch", pending: "pending", unavailable: "unavailable" } as const;
const middeskBusinessId = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;
const researchDate = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/New_York" });

function ResearchLoading() {
  return <Panel title="Extended Research"><p className="sub" role="status">Checking Middesk research access…</p></Panel>;
}

export function MiddeskResearch({ profileId, intakeId, fallback, onBusinessDetailsSaved, onSaveBusiness, onEditContact }: Props) {
  const viewer = useCurrentUser();
  const allowed = viewer.data?.role === Role.SUPER_ADMIN || viewer.data?.role === Role.LOAN_EXEC;
  if (profileId && (!viewer.authReady || viewer.isPending)) return <ResearchLoading />;
  if (!profileId || !viewer.authScope || viewer.isError || !allowed) {
    return <MiddeskSandboxResearch profileId={profileId} fallback={fallback}
      unavailableMessage={profileId && viewer.data && !allowed ? "Live Middesk research requires a Super Admin or Loan Executive account." : undefined} />;
  }
  return <ScopedProductionResearch key={`${viewer.authScope}:${profileId}:${intakeId}`} profileId={profileId}
    intakeId={intakeId} onSaveBusiness={onSaveBusiness} onEditContact={onEditContact}
    authScope={viewer.authScope} fallback={fallback} onBusinessDetailsSaved={onBusinessDetailsSaved}
    canEnterLegalName={viewer.data?.role === Role.SUPER_ADMIN} />;
}

function ScopedProductionResearch({ profileId, intakeId, authScope, fallback, onBusinessDetailsSaved, onSaveBusiness, onEditContact, canEnterLegalName }:
  Props & { profileId: string; authScope: string; canEnterLegalName: boolean }) {
  const api = useAuthedApi();
  const client = useQueryClient();
  const path = `/application-profiles/${encodeURIComponent(profileId)}/middesk/production`;
  const queryKey = ["middesk-production", authScope, profileId];
  const [busy, setBusy] = useState(false);
  // The server owns provider calls. Re-read only the saved report on this file.
  function watchReport({ state: { data, error } }: { state: { data?: MiddeskProductionRead; error: unknown } }) {
    return !busy && data?.enabled && !data.block_reason && !data.activation
      && (!data.intake_id || data.intake_id === intakeId)
      && !(error instanceof ApiError && [401, 403, 404].includes(error.status))
      && hasActiveSync(data.run?.sync);
  }
  const capability = useQuery<MiddeskProductionRead>({
    queryKey,
    retry: false,
    refetchInterval: query => watchReport(query) ? (query.state.error ? 60_000 : 20_000) : false,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: query => watchReport(query) ? "always" : false,
    queryFn: async ({ signal }) => {
      const result = await api<unknown>(path, { signal });
      if (!isMiddeskProductionRead(result)) throw new Error("Invalid Middesk production response");
      return result;
    },
  });

  const [review, setReview] = useState<Review | null>(null);
  const [choices, setChoices] = useState<{ runId?: string; products: MiddeskProductKey[] } | null>(null);
  const [searchReview, setSearchReview] = useState<SearchReview | null>(null);
  const websiteHint = useId();
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const [detailsSaved, setDetailsSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busyRef = useRef(false);
  const request = useRef<Pick<Review, "business" | "identityRevision" | "products"> & { id: string } | null>(null);
  const run = capability.data?.run;
  const evidence = isMiddeskProductionDetails(run?.details) ? run.details : null;
  const ucc = isMiddeskProductionUcc(run?.ucc) ? run.ucc : null;
  const providerBusinessId = run?.provider_business_id;
  const middeskUrl = typeof providerBusinessId === "string" && providerBusinessId.length === 36 && middeskBusinessId.test(providerBusinessId)
    ? `https://app.middesk.com/businesses/${providerBusinessId}` : null;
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
  const activation = capability.data?.activation;
  const linkedIntake = capability.data?.intake_id;
  const mismatched = Boolean((linkedIntake && linkedIntake !== intakeId)
    || (activation?.intake_id && activation.intake_id !== intakeId));
  const tracking = useUccTracking(profileId, "report:" + run?.updated_at,
    !mismatched && !capability.isError && !!capability.data?.enabled && ucc?.status === "complete", run?.id);
  const setupAvailable = !run && !mismatched && !capability.isError && Boolean(business);
  const canEnable = setupAvailable && canEnterLegalName && activation?.state === "can_enable"
    && !!intakeId && activation.intake_id === intakeId && capability.data?.block_reason === "pilot_file_required"
    && !capability.data.enabled;
  const canReview = setupAvailable && capability.data?.enabled === true && !activation && !capability.data.block_reason
    && (Boolean(legalName) || canEnterLegalName);
  const reviewPayload = reviewedBusiness(review);
  const hasResult = run && (run.status === "complete" || run.status === "needs_review");
  const canRefresh = capability.data?.enabled === true && !capability.isError && (run?.status === "pending" || Boolean(hasResult));
  const automatic = hasActiveSync(run?.sync);
  const productMode = capability.data?.products_enabled === true;
  const products = isMiddeskProductList(run?.products) ? run.products : [];
  const suggestions = isMiddeskProductSelection(run?.suggested_products) ? run.suggested_products : [];
  const canOrder = canRefresh && Boolean(hasResult) && !needsRefresh;
  const canRequestUcc = capability.data?.products_enabled === undefined && canOrder
    && ucc?.status === "not_ordered" && ucc.can_request;
  const available = middeskProductKeys.filter(key => productMode && (canReview || products.some(item =>
    item.product === key && item.status === "not_ordered" && item.can_request)));
  const selected = available.filter(key =>
    (choices && choices.runId === run?.id ? choices.products : suggestions).includes(key));
  const webAnalysis = searchReview?.products.includes("web_analysis");
  const savedWebsite = evidence?.website?.trim();
  const addingWebsite = webAnalysis && !savedWebsite;
  const website = addingWebsite ? reviewedWebsite(searchReview?.website ?? "") : null;
  const canSubmitSearches = searchReview && searchReview.runId === run?.id
    && searchReview.businessId === providerBusinessId && searchReview.businessName === evidence?.name
    && (!webAnalysis || searchReview.savedWebsite === savedWebsite)
    && (searchReview.legacy ? canRequestUcc
      : canOrder && searchReview.products.length > 0 && searchReview.products.every(key => available.includes(key)));

  function updateRun(newRun: MiddeskProductionRun) {
    client.setQueryData<MiddeskProductionRead>(queryKey, current => current && { ...current, business: null, run: newRun });
  }

  async function enableFile() {
    if (!canEnable || !intakeId || busyRef.current || capability.isFetching) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      await client.cancelQueries({ queryKey, exact: true });
      const result = await api<unknown>(path + "/access", {
        method: "POST", retryDelaysMs: [],
        body: JSON.stringify({ confirmed: true, intake_id: intakeId }),
      });
      if (!isMiddeskProductionRead(result) || !result.enabled || result.activation || result.block_reason
        || (result.intake_id && result.intake_id !== intakeId)) throw new Error("Unexpected research access response");
      client.setQueryData(queryKey, result);
    } catch {
      const latest = await capability.refetch();
      if (latest.isError || !latest.data?.enabled) {
        setError("Could not confirm access for this application. Check the file link and permissions, then try again.");
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function saveBusiness(changes: Parameters<SaveBusiness>[0]) {
    if (busyRef.current || !onSaveBusiness || !canEnterLegalName || !(canEnable || canReview)
      || !intakeId || (activation?.intake_id ?? linkedIntake) !== intakeId) throw new Error("File is unavailable");
    busyRef.current = true;
    setBusy(true);
    setDetailsSaved(false);
    setError(null);
    try {
      await onSaveBusiness(changes);
      request.current = null;
      setDetailsSaved(true);
      await capability.refetch();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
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
      products: selected,
      identityRevision,
      business: { legal_name: legalName ?? lastBusiness?.legal_name ?? "", address: completeAddress ?? address },
    });
  }

  async function submitReview() {
    if (busyRef.current || !review || !reviewPayload || !canReview) return;
    const sourceStillMatches = review.identityRevision === identityRevision && review.products.every(key => available.includes(key))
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
      || JSON.stringify(request.current.business) !== JSON.stringify(reviewPayload)
      || request.current.products.join() !== review.products.join()) {
      request.current = { business: reviewPayload, products: review.products, identityRevision: review.identityRevision, id: crypto.randomUUID() };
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
          ...(review.products.length ? { products: review.products } : {}),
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

  async function submitSearches() {
    if (busyRef.current || !run || !searchReview || !canSubmitSearches || (addingWebsite && !website)) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    setSearchReview(null);
    try {
      await client.cancelQueries({ queryKey, exact: true });
      const suffix = searchReview.legacy ? "/ucc" : "/orders";
      const result = await api<unknown>(path + "/runs/" + encodeURIComponent(run.id) + suffix, {
        method: "POST", retryDelaysMs: [],
        body: JSON.stringify({
          confirmed: true,
          ...(searchReview.legacy ? {} : { products: searchReview.products }),
          ...(website ? { website } : {}),
        }),
      });
      if (!isMiddeskProductionRun(result) || result.id !== run.id
        || (searchReview.legacy ? !isMiddeskProductionUcc(result.ucc) || result.ucc.status === "not_ordered"
          : !isMiddeskProductList(result.products) || !searchReview.products.every(key =>
            result.products?.some(row => row.product === key && row.status !== "not_ordered")))) {
        throw new Error("Invalid Middesk search response");
      }
      updateRun(result);
      setChoices({ runId: run.id, products: [] });
    } catch {
      setNeedsRefresh(true);
      setError("The search request could not be confirmed. Refresh the report status before trying again.");
      await capability.refetch();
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
      if (productMode ? isMiddeskProductList(result.products) && result.products.length : isMiddeskProductionUcc(result.ucc)) {
        setNeedsRefresh(false);
      }
    } catch {
      setError("The report status could not be refreshed. The saved result is shown below.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  if ((capability.data?.block_reason === "pilot_file_required" && !activation) ||
    (capability.error instanceof ApiError && capability.error.status === 404)) {
    return <MiddeskSandboxResearch profileId={profileId} fallback={fallback}
      unavailableMessage={capability.data?.block_reason === "pilot_file_required"
        ? "Extended Research is unavailable for this file. Ask a Super Admin to check live Middesk access for this application. An EIN alone will not enable access."
        : "The live Middesk research service could not be found. Check this file's research access."} />;
  }
  if (capability.isPending && capability.fetchStatus !== "paused") return <ResearchLoading />;
  const denied = capability.error instanceof ApiError && [401, 403].includes(capability.error.status);
  if (denied || !capability.data) {
    const notice = denied
      ? <p role="status" className="sub">You do not have permission to use Extended Research on this file.</p>
      : <div className={styles.workspace}>
        <p role="status" className="sub">Extended Research availability could not be checked.</p>
        <div><Btn onClick={() => { void capability.refetch(); }}>Check status</Btn></div>
      </div>;
    return fallback ? fallback(notice) : <Panel title="Extended Research">{notice}</Panel>;
  }

  const canEdit = canEnterLegalName && (canEnable || canReview) && onSaveBusiness
    && intakeId && (activation?.intake_id ?? linkedIntake) === intakeId;
  const checks = evidence?.checks?.length ? evidence.checks : run?.findings ?? [];
  const showProducts = productMode && (canReview || (canRefresh && hasResult && products.length > 0));
  const showUcc = (!productMode && hasResult) || (ucc && ucc.status !== "not_ordered");

  const searchResults = products.filter(item => item.status !== "not_ordered" && (item.product !== "ucc_liens" || !showUcc));
  const options = showProducts ? <MiddeskOrderOptions existing={Boolean(run)} businessName={evidence?.name}
    products={products} available={available} selected={selected} disabled={busy || needsRefresh}
    onChange={products => setChoices({ runId: run?.id, products })} /> : null;
  const orderControls = run && options ? <div className={styles.workspace}>
    {options}
    <div className={styles.actions}>
      {available.length ? <Btn variant="pri" disabled={busy || !canOrder || !selected.length}
        onClick={() => {
          setError(null);
          setSearchReview({ runId: run.id, businessId: providerBusinessId, businessName: evidence?.name,
            savedWebsite, legacy: false, products: selected });
        }}>Review additional searches</Btn> : null}
    </div>
  </div> : null;

  return <Panel title="Extended Research" sub="Business verification for underwriting." className={styles.reportPanel}
    actions={capability.data.enabled && !mismatched ? <CellChip tone="acc">Live · Middesk Verify</CellChip> : undefined}>
    <section className={styles.workspace} aria-label="Live Middesk verification" aria-busy={busy}>
      {capability.isError ? <p role="status" className="sub">{run
        ? "Research status is temporarily unavailable. The last saved result is shown below."
        : "Unable to check access. Check saved status before continuing."}</p> : null}
      {!run && !capability.isError ? <MiddeskReadiness data={capability.data} mismatched={mismatched}
        admin={canEnterLegalName} busy={busy || capability.isFetching}
        onEditContact={canEnterLegalName && intakeId && (activation?.intake_id ?? linkedIntake) === intakeId ? onEditContact : undefined}
        onEnable={canEnable ? enableFile : undefined} onSave={canEdit ? saveBusiness : undefined}
        onCheck={() => { setError(null); void capability.refetch(); }} /> : null}
      {!run && options}
      {productMode && hasResult && !products.length && canRefresh ?
        <p className="sub">{!evidence?.checks?.length
          ? "This saved report shows a summary. Use Refresh report status to sync the existing Middesk record without ordering a new search."
          : "Refresh the report status to check available searches on this Middesk record."}</p> : null}
      {canReview || canRefresh || middeskUrl || capability.isError || run?.status === "submitting" ? <div className={styles.actions}>
        {canReview ? <Btn variant="pri" disabled={busy} onClick={openReview}>
          Review business verification
        </Btn> : null}
        {canRefresh ? <Btn disabled={busy} onClick={() => { void refreshRun(); }}>Refresh report status</Btn> : null}
        {middeskUrl ? <BtnLink href={middeskUrl} target="_blank" rel="noopener noreferrer">Open in Middesk</BtnLink> : null}
        {capability.isError || (!run && error) || run?.status === "submitting" ? <Btn disabled={busy} onClick={() => { void capability.refetch(); }}>Check saved status</Btn> : null}
      </div> : null}
      {detailsSaved ? <p role="status" className="sub">Business details saved on this file.</p> : null}
      {busy ? <p role="status" className="sub">Updating research status…</p> : null}
      {error ? <p role="alert" className={styles.error}>{error}</p> : null}
      {run ? <div className={styles.receipt}>
        <div className={styles.researchHeading}>
          <CellChip tone={run.status === "needs_review" || run.status === "failed" || run.status === "submission_unconfirmed" ? "warn" : "acc"}>
            {productMode ? "Verify · " : ""}{statusLabels[run.status]}
          </CellChip>
          <span className="sub">Requested <time dateTime={run.created_at}>{researchDate.format(new Date(run.created_at))}</time>
            {" · Last updated "}<time dateTime={run.updated_at}>{researchDate.format(new Date(run.updated_at))}</time> ET</span>
        </div>
        <MiddeskSyncStatus sync={run.sync} products={products} ucc={ucc} stale={capability.isError} />
        {run.status === "submission_unconfirmed" ? <p role="status" className="sub">
          Middesk did not confirm receipt of the order. Contact an administrator to reconcile it before any new submission.
        </p> : null}
        {run.status === "pending" || run.status === "submitting" ?
          <>
            <p role="status" className="sub">The verification is in progress.{!automatic && " Check the report status when it is ready."}</p>
            <MiddeskOrderSummary selected={suggestions} />
          </> : null}
        {run.status === "failed" ? <p role="status" className="sub">Middesk could not complete the verification. Contact an administrator to review this run.</p> : null}
        {hasResult || checks.length || searchResults.length || showUcc || (evidence && hasProviderEvidence(evidence)) ?
          <MiddeskReportCockpit key={run.id}
            details={evidence} products={products} ucc={ucc}
            findings={checks.map(finding => ({
              key: finding.category, label: finding.label, status: findingStatus[finding.status], detail: finding.detail, subLabel: finding.sub_label,
            }))}
            searches={searchResults.length ? <MiddeskProductResults products={searchResults} automatic={automatic} /> : null}
            filings={showUcc ? <>{tracking.overview}
              <MiddeskUccResults renderTracking={tracking.renderFiling} automatic={automatic} ucc={ucc} product={products.find(item => item.product === "ucc_liens")}
              canRequest={canRequestUcc} busy={busy}
              onReview={() => {
                setError(null);
                setSearchReview({ runId: run.id, businessId: providerBusinessId, businessName: evidence?.name,
                  legacy: true, products: ["ucc_liens"] });
              }} /></> : null}
            evidence={evidence && hasProviderEvidence(evidence) ? <MiddeskProductionEvidence details={evidence} /> : hasResult ?
              <p className="sub">Refresh the report status to retrieve available details for this saved verification.</p> : null}
            orders={orderControls}
            preview={hasResult && run.report_available ? <MiddeskReportPreview profileId={profileId} runId={run.id} production /> : null}
          /> : null}
      </div> : null}
    </section>
    {tracking.editor}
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
      <MiddeskOrderSummary selected={review.products} />
      <Callout tone="acc">{review.manualName || review.manualAddress
        ? "Confirm and run saves the completed business details on this file and sends the name and address to Middesk for verification."
        : "Confirm and run sends the name and address above to Middesk for a live business verification."} Verify may incur a fee.</Callout>
    </Drawer> : null}
    {searchReview && searchReview.runId === run?.id ? <Drawer open width="md" onClose={() => setSearchReview(null)}
      title={searchReview.legacy ? "Review UCC search" : "Review additional searches"}
      sub="Add searches to the existing Middesk record on this file."
      footer={<>
        <Btn type="button" onClick={() => setSearchReview(null)}>Cancel</Btn>
        <Btn type="button" variant="pri" disabled={!canSubmitSearches || busy || (addingWebsite && !website)}
          onClick={() => { void submitSearches(); }}>Confirm and search</Btn>
      </>}>
      <p className={styles.uccBusiness}><strong>{evidence?.name || (middeskUrl ? providerBusinessId : "Linked business on this file")}</strong></p>
      <MiddeskOrderSummary existing selected={searchReview.products} />
      {webAnalysis && (addingWebsite ? <div className={styles.fields}>
        <label><span className="lbl">Business website</span>
          <Input required inputMode="url" autoCapitalize="none" spellCheck={false} maxLength={255}
            placeholder="www.example.com" value={searchReview.website ?? ""}
            aria-invalid={Boolean(searchReview.website && !website)} aria-describedby={websiteHint}
            onChange={event => setSearchReview({ ...searchReview, website: event.target.value })} />
        </label>
        <p id={websiteHint} className={searchReview.website && !website ? styles.error : "sub"}>
          {website ? <>Confirming saves <strong>{website}</strong> to this business in Middesk for Web Analysis.</>
            : "Web Analysis requires a public domain such as www.example.com. Leave out paths, ports and query strings."}
        </p>
      </div> : <dl className={styles.fields}><div><dt className="lbl">Business website</dt><dd>{savedWebsite}</dd></div></dl>)}
      {canSubmitSearches ? <Callout tone="warn">Each selected search may incur a fee. Confirm and search places a live order with Middesk.</Callout>
        : <Callout tone="warn">Order availability changed. Close this review and refresh the report status.</Callout>}
    </Drawer> : null}
  </Panel>;
}
