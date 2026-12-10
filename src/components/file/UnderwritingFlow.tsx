"use client";
import { ActionIcon } from "@/components/ds/ActionIcon";

import { fileHref } from "@/lib/fileRoutes";
import { useCoverageClosing } from "@/hooks/useCoverageClosing";
import { FileWorkspaceLink, useFileWorkspace } from "@/components/file/FileWorkspaceContext";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Btn, Callout, CellChip, cx } from "@/components/ds";
import { Icon } from "@/components/design-system/Icon";
import { ClosingStipulationsPanel } from "@/components/file/ClosingStipulationsPanel";
import { CoverageClosingPanel } from "@/components/file/CoverageClosingPanel";
import { feePricingLabel, feeReviewMessage } from "@/lib/dealEconomics";
import { FeeAllocationEditor } from "@/components/payments/FeeAllocationEditor";
import { OfferDeliveryHistory } from "@/components/communications/OfferDeliveryHistory";
import { useClosingStipulations } from "@/hooks/useApi";
import type { OfferDeliveryReceipt, OfferSelection } from "@/components/communications/OfferDeliveryComposer";
import type { ApplicationUnderwritingState } from "@/lib/applicationProfile";
import type { UnderwritingLifecycleStatus } from "@/lib/unifiedOperator";
import type { WorkingFinancing } from "@/lib/workingFinancing";
import { currentTermsDelivery, deliveredToClient, termsReferenceMatches, type OfferDelivery } from "@/lib/offerDeliveryState";
import { DeskDecisionDrawer, type DeskDecisionResponse, type DeskDecisionTerms } from "@/components/communications/DeskDecisionDrawer";
import { FinancingProposalSummary } from "./FinancingProposalSummary";
import { CoverageNotice, type CoverageNoticeValue } from "@/components/file/financials/CoverageNotice";
import { liveFinancingPreview } from "@/lib/liveFinancingPreview";
import { SavedTermsDownload } from "@/components/application/SavedTermsDownload";
import { PageActionMenu } from "@/components/ds/PageActionMenu";
import styles from "./UnderwritingFlow.module.css";

/** The immutable terms saved by the same editor used in Financials. */
export type TermsOnFile = {
  kind: "production_term_sheet" | "application_term_sheet";
  id: string; version: number; status: string; label: string;
  amount: number | null; ratePct: number | null; termMonths: number | null;
  structureLabel: string | null; interestOnlyMonths: number; paymentMonthly: number | null; paymentAmount?: number | null; paymentLabel?: string;
  coverageAfter: number | null; recordedAt: string | null; sentToClient: boolean;
};
type StepState = "todo" | "current" | "done" | "warn";
type StepKey = "terms" | "close" | "offer";
const money = (v: number | null | undefined, digits = 0) => v == null || !Number.isFinite(v) ? "—" : new Intl.NumberFormat(undefined, { style: "currency", currency: "USD", maximumFractionDigits: digits, minimumFractionDigits: digits }).format(v);
const when = (v: string | null | undefined) => v ? new Date(v).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "";
const ratio = (v: number | null | undefined) => v == null ? "—" : `${v.toFixed(2)}x`;

function Step({ state, sub, children, step, active }: { n: number; title: string; state: StepState; chip: string; sub: string; children: ReactNode; step: StepKey; active: StepKey }) {
  return <section className={cx("uw-step", state, styles.step)} id={`uw-${step}`} role="tabpanel" aria-labelledby={`uw-tab-${step}`} hidden={active !== step}>
    <p className={styles.description}>{sub}</p>
    <div className="uw-step-body">{children}</div>
  </section>;
}

export function UnderwritingFlow({ profileId, terms, termsLoading, termsActions, programSelection, onEditTerms, financing, requestedAmount, onCoveragePlan, coverageNotice, onOpenEarningsPlan, underwriting, statusLabel, saving, error, onStatusChange, onResponseRecorded, forecastEarnings, feeInfo, offer, marketplace, publication, loanId, initialStep = "terms", stepRequest = 0, onStepChange, onOpenFinancials, canUnderwrite, embeddedInFinancials = false }: {
  profileId: string; terms: TermsOnFile | null; termsLoading: boolean; termsActions?: ReactNode; programSelection?: ReactNode; onEditTerms: () => void;
  financing?: WorkingFinancing | null; requestedAmount?: number | null; onCoveragePlan?: () => void;
  /** Coverage after these terms, worked out on the Financials tab from the same figures as its strip. */
  coverageNotice?: CoverageNoticeValue | null;
  /** Where "Open earnings plan" goes when the tools do not open in their own tabs. */
  onOpenEarningsPlan?: () => void;
  underwriting: ApplicationUnderwritingState | null; statusLabel: string;
  saving: boolean; error: string | null;
  onStatusChange: (status: UnderwritingLifecycleStatus) => void;
  onEditFees: () => void; onResponseRecorded?: () => Promise<unknown> | void; forecastEarnings: number | null;
  feeInfo: { vertical?: "real_estate" | "main_street" | "dealer" | "mca"; capPercent?: number | null; reviewRequired?: boolean; reviewReason?: string | null; label?: string | null };
  marketplace?: ReactNode; publication?: { published: boolean; label?: string };
  offer: { termsSelection: OfferSelection | null; merchantSelection: OfferSelection | null; merchantStatus: string | null; merchantStrip: ReactNode; selectedKeys: string[]; onSelectedKeys: (keys: string[]) => void; onCompose: () => void; receipt: OfferDeliveryReceipt | null; contactSuppressed: boolean };
  loanId: string | null; initialStep?: StepKey; stepRequest?: number; onStepChange?: (step: StepKey) => void; onOpenFinancials?: () => void; canUnderwrite: boolean;
  /** Financials already owns the loan structure, program selection and live preview. */
  embeddedInFinancials?: boolean;
}) {
  const fileWorkspace = useFileWorkspace();
  const [active, setActive] = useState<StepKey>(initialStep);
  const [deliveries, setDeliveries] = useState<OfferDelivery[] | null>(null);
  const [historyError, setHistoryError] = useState("");
  const [achOpen, setAchOpen] = useState(false);
  const [merchantOpen, setMerchantOpen] = useState(false);
  const [termsView, setTermsView] = useState<"decision" | "delivery" | "history">("decision");
  const [desk, setDesk] = useState<{ response: DeskDecisionResponse; mode: "client" | "internal"; terms: DeskDecisionTerms } | null>(null);
  const [deskRecorded, setDeskRecorded] = useState(0);
  useEffect(() => { setActive(initialStep); if (initialStep === "terms") setTermsView("decision"); }, [profileId, initialStep, stepRequest]);
  useEffect(() => { setDeliveries(null); setHistoryError(""); setAchOpen(false); setMerchantOpen(false); setTermsView("decision"); setDesk(null); }, [profileId]);
  const navigate = (step: StepKey) => { setActive(step); if (step === "terms") setTermsView("decision"); onStepChange?.(step); };
  const closing = useCoverageClosing(terms && { profileId, kind: terms.kind, termSheetId: terms.id, version: terms.version }, Boolean(terms));
  const response = useMemo(() => currentTermsDelivery(deliveries ?? [], terms), [deliveries, terms]);
  const decision = response?.item.decision_status ?? response?.item.status;
  const closingStatus = closing.data?.status;
  const declined = decision === "declined" || closingStatus === "declined";
  const acceptedRef = underwriting?.accepted_terms_ref ?? null;
  const accepted = underwriting?.accepted_amount != null;
  const termsMoved = accepted && !termsReferenceMatches(acceptedRef, terms);
  const closed = closingStatus === "closed" || (!closingStatus && underwriting?.underwriting_status === "closed_won" && termsReferenceMatches(acceptedRef, terms));
  const currentAccepted = !declined && (closingStatus === "accepted" || closingStatus === "scheduled" || closingStatus === "closed" ||
    (!termsMoved && (decision === "accepted" || termsReferenceMatches(acceptedRef, terms))));
  const deskDecided = response?.item.response_channel === "desk";
  const internalDecision = deskDecided && response?.item.response_basis === "desk_approval";
  const attributionUnknown = deskDecided && !response?.item.response_basis;
  const offerSent = deliveredToClient(deliveries ?? [], terms) || (Boolean(terms?.sentToClient) && !deskDecided);
  const selectedTerms = offer.termsSelection && offer.termsSelection.ref.kind !== "merchant_offer" && offer.termsSelection.ref.term_sheet_id === terms?.id && offer.termsSelection.ref.expected_version === terms.version ? offer.termsSelection : null;
  const deskTerms: DeskDecisionTerms | null = terms ? { kind: terms.kind, id: terms.id, version: terms.version, label: selectedTerms?.label ?? terms.label, description: selectedTerms?.description ?? null } : null;
  const canDeskDecide = canUnderwrite && !termsLoading && !saving && deliveries !== null && !historyError && Boolean(deskTerms)
    && !closed && !declined && !currentAccepted && closingStatus !== "superseded" && !(closing.canRead && (closing.isPending || closing.isError));
  const approvalBlockers = closingStatus === "awaiting_decision" ? closing.data?.blockers ?? [] : [];
  const deskMatchesCurrent = desk && termsReferenceMatches(desk.terms, terms);
  useEffect(() => {
    if (desk && (!deskMatchesCurrent || currentAccepted || declined || closed)) setDesk(null);
  }, [desk, deskMatchesCurrent, currentAccepted, declined, closed]);
  const openDecision = (choice: DeskDecisionResponse, mode: "client" | "internal") => {
    if (canDeskDecide && deskTerms && (choice === "declined" || approvalBlockers.length === 0)) setDesk({ response: choice, mode, terms: deskTerms });
  };
  const stips = useClosingStipulations(profileId, currentAccepted);
  const openStips = stips.data?.open_count ?? null;
  const readyToClose = Boolean(stips.data?.ready_to_close);
  const preview = liveFinancingPreview(financing, terms);
  const responseLabel = declined ? "Declined" : currentAccepted ? (internalDecision ? "Internal desk approval" : attributionUnknown ? "Recorded approval" : "Approved") : termsMoved ? "Revised terms" : offerSent ? "Awaiting client response" : terms ? "Awaiting decision" : "Set up terms";
  const states: Record<StepKey, StepState> = {
    terms: declined || financing?.dirty ? "warn" : currentAccepted ? "done" : "current",
    close: closed ? "done" : currentAccepted ? "current" : "todo",
    offer: publication?.published ? "done" : "todo",
  };
  useEffect(() => {
    if (offer.termsSelection && offer.selectedKeys.length === 0) offer.onSelectedKeys([offer.termsSelection.key]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offer.termsSelection?.key]);
  const feeEconomics = underwriting?.fee_economics;
  const points = underwriting?.forecast_fee_points ?? null;
  const consulting = feeEconomics ? underwriting?.forecast_consulting_earnings ?? (feeEconomics.amount_basis !== "proposal_amount" ? feeEconomics.consulting_amount : null) : underwriting?.forecast_consulting_fee ?? null;
  const originationFee = feeEconomics ? underwriting?.forecast_origination_earnings ?? (feeEconomics.amount_basis !== "proposal_amount" ? feeEconomics.origination_amount : null) : underwriting?.accepted_amount != null && points != null ? underwriting.accepted_amount * points / 100 : null;
  const rail = [
    { key: "terms", title: embeddedInFinancials ? "Client decision" : "Client terms", summary: terms ? `v${terms.version} · ${money(terms.amount)} · ${responseLabel}` : "Set up financing and record a decision" },
    { key: "close", title: "Closing", summary: closed ? "Closed / funded" : closingStatus === "scheduled" ? "Closing scheduled" : currentAccepted ? (openStips == null ? "Review closing conditions" : readyToClose ? "Ready to close" : `${openStips} conditions open`) : "After terms approval" },
    { key: "offer", title: "Marketplace", summary: publication?.published ? publication.label ?? "Published" : "Optional investor listing" },
  ] as const;
  return <div className={cx("uw-flow", styles.flow)} role="region" aria-label="Client decision and closing">
    <header className={styles.heading}><div><h3>Decision &amp; closing</h3><p className="sub">{embeddedInFinancials ? "Decisions and delivery stay linked to the saved terms version." : <>One shared loan · {fileWorkspace ? <a className="linky" href={fileHref(fileWorkspace.intakeId, "financials")} target="_blank" rel="noopener noreferrer">View Financials</a> : onOpenFinancials ? <button type="button" className="linklike" onClick={onOpenFinancials}>View Financials</button> : "Financials and Underwriting"}</>}</p></div><CellChip tone={closed ? "ok" : "mut"}>{statusLabel}</CellChip></header>
    <div className={cx("uw-rail", styles.tabs)} role="tablist" aria-label="Underwriting steps">
      {rail.map((step, i) => <button type="button" key={step.key} id={`uw-tab-${step.key}`} role="tab" aria-selected={active === step.key} aria-controls={`uw-${step.key}`} title={step.summary} tabIndex={active === step.key ? 0 : -1} className={cx("uw-rail-step", styles.tab, states[step.key], active === step.key && "on")} onClick={() => navigate(step.key)} onKeyDown={event => {
        const next = event.key === "ArrowRight" ? (i + 1) % rail.length : event.key === "ArrowLeft" ? (i + rail.length - 1) % rail.length : event.key === "Home" ? 0 : event.key === "End" ? rail.length - 1 : null;
        if (next != null) { event.preventDefault(); navigate(rail[next].key); document.getElementById(`uw-tab-${rail[next].key}`)?.focus(); }
      }}>{step.title}{states[step.key] === "done" && <span className={styles.tabStatus} aria-label="Complete"><Icon name="check" size={12} /></span>}</button>)}
    </div>
    {error ? <Callout tone="bad">{error}</Callout> : null}

    <Step n={1} step="terms" active={active} title={embeddedInFinancials ? "Client decision" : "Client terms"} state={states.terms} chip={financing?.dirty ? "Working draft" : terms ? `Saved v${terms.version}` : "Not started"} sub={embeddedInFinancials ? "Record the decision on the saved terms. Loan structure and pricing stay in the shared terms editor." : "Set up the loan in Financials, save its terms, and record the decision on that version."}>
      <div className={styles.decisionBar}>
        <div className={styles.decisionContext}><span className="sub">{terms ? `Saved v${terms.version} · ${money(terms.amount)}${terms.ratePct != null ? ` · ${terms.ratePct}%` : ""}${terms.termMonths ? ` · ${terms.termMonths} months` : ""}` : "Save a terms version to record the client’s response."}</span><CellChip tone={declined ? "warn" : currentAccepted ? "ok" : "mut"}>{responseLabel}</CellChip></div>
        <div className={styles.actions}>
          {termsView === "decision" && currentAccepted ? <Btn variant="pri" onClick={() => navigate("close")}>{closed ? "Review funded closing" : "Continue to closing"}<Icon name="chevR" size={14} /></Btn> : termsView === "decision" && terms && !declined && !closed && canUnderwrite ? <Btn variant="pri" disabled={!canDeskDecide || !!approvalBlockers.length} onClick={() => openDecision("accepted", "client")}><Icon name="check" size={14} />Record client approval</Btn> : termsView === "decision" && !terms ? <Btn variant="pri" onClick={onEditTerms} disabled={termsLoading || saving}>Set client terms</Btn> : null}
          <SavedTermsDownload profileId={profileId} kind={terms?.kind ?? "application_term_sheet"} version={terms?.version} disabled={termsLoading || saving} renderTrigger={download => <PageActionMenu label="Decision actions" showLabel triggerLabel="More actions" items={[
            { label:terms ? "Review saved terms" : "Set client terms", group:"Saved terms", onSelect:onEditTerms, disabled:termsLoading || saving },
            { label:download.label, group:"Saved terms", onSelect:download.onDownload, disabled:download.disabled },
            { label:"Prepare client delivery", group:"Client delivery", onSelect:() => setTermsView("delivery") },
            { label:"Delivery history", group:"Client delivery", onSelect:() => setTermsView("history") },
            { label:"Record client denial", group:"Other decisions", tone:"danger", onSelect:() => openDecision("declined", "client"), disabled:!canDeskDecide, hidden:!terms || declined || currentAccepted || closed || !canUnderwrite },
            { label:"Internal desk approval", group:"Other decisions", onSelect:() => openDecision("accepted", "internal"), disabled:!canDeskDecide || !!approvalBlockers.length, hidden:!terms || declined || currentAccepted || closed || !canUnderwrite },
          ]} />} />
        </div>
      </div>
      {embeddedInFinancials && financing?.dirty ? <Callout tone="warn">Working changes are not part of this saved version. Save revised terms before recording a decision on those changes.</Callout> : null}
      <div className={styles.contentView} hidden={termsView !== "decision"}>
      <section className="uw-client-decision" aria-label="Client decision">
        {declined || currentAccepted ? <div>
          <b>{internalDecision ? "Internal desk approval." : attributionUnknown || (currentAccepted && !response) ? "Decision on file." : declined ? "The client declined these terms." : "Client accepted."}</b>
          {response?.item.decision_contact_name && ` From ${response.item.decision_contact_name}.`}{response?.item.responded_name ? ` ${deskDecided ? "Recorded by " : ""}${response.item.responded_name}` : ""}{response?.item.responded_at ? ` · ${when(response.item.responded_at)}` : ""}
          {response?.item.response_statement && <p className="sub">{response.item.response_statement}</p>}
          {declined && <p className="sub">Save revised terms to request a new decision.</p>}
        </div> : termsMoved ? <Callout tone="warn">{acceptedRef ? `The recorded acceptance answers ${acceptedRef.label} v${acceptedRef.version}.` : "An earlier acceptance has no linked terms version."} The current version needs its own decision.</Callout> : null}
        {historyError || (closing.canRead && closing.isError) ? <Callout tone="warn"><span role="alert">The saved decision could not be verified.</span>{" "}
          <ActionIcon icon="refresh" label={"Retry decision status"} type="button" className="linklike" onClick={() => { setDeskRecorded(count => count + 1); if (closing.canRead) void closing.refetch(); }} />
        </Callout> : null}
        {closing.data?.blockers.length ? <Callout tone="warn">
          {closing.data.blockers.map(message => <p key={message}>{message}</p>)}
          {fileWorkspace && !fileWorkspace.pageMode ? <FileWorkspaceLink tool="terms">Review the saved terms</FileWorkspaceLink> : <Btn size="sm" onClick={onEditTerms}>Review the saved terms</Btn>}
        </Callout> : null}
      </section>
      {!embeddedInFinancials ? <>
      {fileWorkspace && !fileWorkspace.pageMode ? <FileWorkspaceLink tool="use-of-funds">Program criteria and use of funds</FileWorkspaceLink> : programSelection}
      <div className="uw-terms-layout">
        <div className="grid g12">
          <FinancingProposalSummary value={financing ?? null} saved={underwriting?.financing} terms={terms} requestedAmount={requestedAmount} onEdit={onEditTerms} onCoverage={onCoveragePlan} />
          {!financing?.dirty ? <CoverageNotice notice={coverageNotice} onOpenPlan={onOpenEarningsPlan} /> : null}
          <div className="uw-actions">{fileWorkspace && !fileWorkspace.pageMode ? <FileWorkspaceLink tool="terms" disabled={termsLoading || saving}>Open full terms</FileWorkspaceLink> : <Btn variant="pri" onClick={onEditTerms} disabled={termsLoading || saving}><Icon name="maximize" size={14} />Open full terms</Btn>}<span className="sub">Loan terms · Amortization & risk · Collateral · Investment & costs</span></div>
          {financing?.dirty ? <Callout tone="warn">The preview follows your working loan and fee calculations. Save a new terms version to record these changes.</Callout> : null}
          {termsActions ? <div className="uw-terms-actions">{termsActions}</div> : null}
        </div>
        {fileWorkspace && !fileWorkspace.pageMode ? <FileWorkspaceLink tool="terms" className="uw-terms-preview" disabled={termsLoading || saving}>
          <div className="uw-preview-brand"><span className="qc-mini">QC</span><span><b>Qualified Commercial</b><small>Financing terms</small></span><Icon name="maximize" size={16} /></div>
          <div className="uw-preview-content"><small>{!preview.working && termsLoading ? "Reading saved terms…" : preview.label}</small><strong>{preview.pending ? "Calculating…" : preview.working ? preview.hasLoan ? money(preview.amount) : "No working loan" : terms ? money(preview.amount) : "Create client terms"}</strong><span>{preview.working ? "Shared financing plan" : terms?.label ?? "Structure the loan in the full editor"}</span><div className="uw-terms-figures"><div><small>Rate</small><b>{preview.ratePct != null ? `${preview.ratePct}%` : "—"}</b></div><div><small>Maturity</small><b>{preview.termMonths ? `${preview.termMonths} months` : "—"}</b></div><div><small>{preview.paymentLabel}</small><b>{preview.pending ? "Calculating…" : money(preview.paymentAmount, 2)}</b></div><div><small>Coverage after</small><b>{preview.pending ? "Calculating…" : ratio(preview.coverageAfter)}</b></div></div><small>{preview.structureLabel}{preview.interestOnlyMonths ? ` · ${preview.interestOnlyMonths} interest-only months` : ""}{!preview.working && terms?.recordedAt ? ` · ${when(terms.recordedAt)}` : ""}</small>{preview.working && terms ? <small aria-label="Saved terms reference">Saved terms v{terms.version} · {money(terms.amount)}. Delivery and acceptance remain linked to that version.</small> : null}<span className="uw-preview-edit"><Icon name="pencil" size={13} />Open to edit and view the full preview</span></div>
        </FileWorkspaceLink> : <button className="uw-terms-preview" type="button" onClick={onEditTerms} disabled={termsLoading || saving} aria-label={preview.working ? "Working financing preview" : terms ? `Preview and edit client terms version ${terms.version}` : "Create client terms"}>
          <div className="uw-preview-brand"><span className="qc-mini">QC</span><span><b>Qualified Commercial</b><small>Financing terms</small></span><Icon name="maximize" size={16} /></div>
          <div className="uw-preview-content"><small>{!preview.working && termsLoading ? "Reading saved terms…" : preview.label}</small><strong>{preview.pending ? "Calculating…" : preview.working ? preview.hasLoan ? money(preview.amount) : "No working loan" : terms ? money(preview.amount) : "Create client terms"}</strong><span>{preview.working ? "Shared financing plan" : terms?.label ?? "Structure the loan in the full editor"}</span><div className="uw-terms-figures"><div><small>Rate</small><b>{preview.ratePct != null ? `${preview.ratePct}%` : "—"}</b></div><div><small>Maturity</small><b>{preview.termMonths ? `${preview.termMonths} months` : "—"}</b></div><div><small>{preview.paymentLabel}</small><b>{preview.pending ? "Calculating…" : money(preview.paymentAmount, 2)}</b></div><div><small>Coverage after</small><b>{preview.pending ? "Calculating…" : ratio(preview.coverageAfter)}</b></div></div><small>{preview.structureLabel}{preview.interestOnlyMonths ? ` · ${preview.interestOnlyMonths} interest-only months` : ""}{!preview.working && terms?.recordedAt ? ` · ${when(terms.recordedAt)}` : ""}</small>{preview.working && terms ? <small aria-label="Saved terms reference">Saved terms v{terms.version} · {money(terms.amount)}. Delivery and acceptance remain linked to that version.</small> : null}<span className="uw-preview-edit"><Icon name="pencil" size={13} />Open to edit and view the full preview</span></div>
        </button>}
      </div>
      </> : null}
      </div>
      <div className={styles.deliveryView} hidden={termsView !== "delivery"}>
        <header className={styles.viewHeader}><h4>Client delivery</h4><button type="button" className="linklike" onClick={() => setTermsView("decision")}>Back to client decision</button></header>
      <section className="uw-delivery" aria-label="Deliver terms to client"><div className="uw-terms-actions"><CellChip tone={offerSent ? "ok" : "mut"}>{offerSent ? "Available to client" : "Not delivered"}</CellChip></div>
        {embeddedInFinancials && termsActions ? <div className="uw-terms-actions">{termsActions}</div> : null}
        <div className="uw-offer-items">{[offer.termsSelection, offer.merchantSelection].filter((item): item is OfferSelection => Boolean(item)).map(item => <label className="uw-offer-item" key={item.key}><input type="checkbox" checked={offer.selectedKeys.includes(item.key)} onChange={event => offer.onSelectedKeys(event.target.checked ? [...new Set([...offer.selectedKeys, item.key])] : offer.selectedKeys.filter(key => key !== item.key))} /><span><b>{item.label}</b><small>{item.description}</small></span></label>)}</div>
        {!terms ? <p className="sub">Save a terms version before preparing delivery.</p> : null}
        <div className="uw-actions"><Btn variant="pri" disabled={!canUnderwrite || !offer.selectedKeys.length || offer.contactSuppressed || saving} onClick={offer.onCompose} title={offer.contactSuppressed ? "Direct client contact is suppressed on this file" : undefined}><Icon name="send" size={14} />{offerSent ? "Review client delivery" : "Prepare client delivery"}</Btn><button type="button" className="linklike" onClick={() => setMerchantOpen(value => !value)}>{merchantOpen ? "Hide processing offer" : "Processing offer (optional)"}</button></div>
        {offer.contactSuppressed && <p className="sub">Direct client contact is turned off on this file. You can record a response received through another channel.</p>}
        {merchantOpen ? <div className="uw-sub">{offer.merchantStrip}</div> : null}
      </section>
      </div>
      <div className={styles.deliveryView} hidden={termsView !== "history"}>
        <header className={styles.viewHeader}><h4>Delivery history</h4><button type="button" className="linklike" onClick={() => setTermsView("decision")}>Back to client decision</button></header>
        <OfferDeliveryHistory key={profileId} profileId={profileId} refreshKey={`${offer.receipt?.id ?? ""}:${deskRecorded}`} expanded responseActions canRecordResponse={canUnderwrite && !saving} onRead={rows => { setDeliveries(rows); setHistoryError(""); }} onReadError={setHistoryError} onResponseRecorded={async () => { setTermsView("decision"); await onResponseRecorded?.(); }} />
      </div>
    </Step>

    <Step n={2} step="close" active={active} title="Closing" state={states.close} chip={closed ? "Closed / funded" : !currentAccepted ? "Awaiting acceptance" : readyToClose ? "Ready to close" : `${openStips ?? "-"} conditions open`} sub="Schedule the closing. When funds settle, record the payoffs and activate the loan and its payment schedule.">
      {!currentAccepted && !closed ? <Callout tone="mut">Confirm acceptance of the current terms before scheduling closing. <button type="button" className="linklike" onClick={() => navigate("terms")}>Review client terms</button></Callout> : null}
      <ClosingStipulationsPanel profileId={profileId} canEdit={canUnderwrite && currentAccepted} onOpenEconomics={() => navigate("terms")} />
      {terms && <CoverageClosingPanel active={active === "close"} key={`${profileId}/${terms.id}/${terms.version}`}
        profileId={profileId} kind={terms.kind} termSheetId={terms.id} version={terms.version}
        canEdit={canUnderwrite} disabled={saving || Boolean(financing?.dirty)} embedded showDecision={false} onSaved={onResponseRecorded} />}
      {currentAccepted ? <>
        <div className="uw-accept-grid"><div><span className="sub">{feeInfo.label || "Origination fee"}{feeEconomics ? ` · ${feePricingLabel(feeEconomics, "origination")}` : points != null ? ` · ${points}%` : ""}</span><strong>{money(originationFee)}</strong></div><div><span className="sub">Consulting fee</span><strong>{money(consulting ?? 0)}</strong></div><div><span className="sub">Accepted-basis earnings</span><strong>{money(forecastEarnings)}</strong></div></div>
        {feeInfo.reviewRequired ? <Callout tone="bad">{feeReviewMessage(feeInfo.reviewReason, feeInfo.capPercent)}</Callout> : null}
        <div className={styles.closingTools}><PageActionMenu label="Closing actions" showLabel triggerLabel="More closing actions" items={[
          { label:achOpen ? "Hide fee collection (ACH)" : "Fee collection (ACH)", group:"Fees and costs", onSelect:() => setAchOpen(value => !value) },
          { label:"Review costs in full terms", group:"Fees and costs", onSelect:onEditTerms, disabled:termsLoading || saving },
          { label:"Open funding file", group:"Funding file", href:loanId ? `/loans/${loanId}` : undefined, hidden:!loanId || embeddedInFinancials },
          { label:"Closed lost", group:"File status", tone:"danger", onSelect:() => onStatusChange("closed_lost"), disabled:saving || !canUnderwrite, hidden:closed },
        ]} /></div>
        {achOpen ? <div className="uw-sub"><FeeAllocationEditor profileId={profileId} originationFee={originationFee ?? 0} consultingFee={consulting ?? 0} authoritative compact /></div> : null}
      </> : null}
    </Step>
    <Step n={3} step="offer" active={active} title="Marketplace" state={states.offer} chip={publication?.published ? publication.label ?? "Published" : "Optional"} sub="Prepare and publish an investor listing when you want to raise capital for this loan. Client approval and closing run independently.">
      {marketplace ?? <p className="sub">Marketplace preparation is unavailable on this file.</p>}
    </Step>
    {desk && deskMatchesCurrent && canDeskDecide && <DeskDecisionDrawer open onClose={() => setDesk(null)} profileId={profileId} terms={desk.terms} mode={desk.mode} initialResponse={desk.response} workingChanges={Boolean(financing?.dirty)}
      onRecorded={async ({ delivery }) => { setDeliveries(rows => [delivery, ...(rows ?? []).filter(row => row.id !== delivery.id)]); setDeskRecorded(count => count + 1); await onResponseRecorded?.(); }} />}
  </div>;
}
