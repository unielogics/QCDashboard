"use client";

import { FileWorkspaceLink, useFileWorkspace } from "@/components/file/FileWorkspaceContext";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Btn, Callout, CellChip, cx } from "@/components/ds";
import { Icon } from "@/components/design-system/Icon";
import { ClosingStipulationsPanel } from "@/components/file/ClosingStipulationsPanel";
import { CoverageClosingPanel } from "@/components/file/CoverageClosingPanel";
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

/** The immutable terms saved by the same editor used in Financials. */
export type TermsOnFile = {
  kind: "production_term_sheet" | "application_term_sheet";
  id: string; version: number; status: string; label: string;
  amount: number | null; ratePct: number | null; termMonths: number | null;
  structureLabel: string | null; interestOnlyMonths: number; paymentMonthly: number | null; paymentAmount?: number | null; paymentLabel?: string;
  coverageAfter: number | null; recordedAt: string | null; sentToClient: boolean;
};
type StepState = "todo" | "current" | "done" | "warn";
type StepKey = "terms" | "offer" | "accepted" | "close";
const money = (v: number | null | undefined, digits = 0) => v == null || !Number.isFinite(v) ? "—" : new Intl.NumberFormat(undefined, { style: "currency", currency: "USD", maximumFractionDigits: digits, minimumFractionDigits: digits }).format(v);
const when = (v: string | null | undefined) => v ? new Date(v).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "";
const ratio = (v: number | null | undefined) => v == null ? "—" : `${v.toFixed(2)}x`;

function Step({ n, title, state, chip, sub, children, step, active }: { n: number; title: string; state: StepState; chip: string; sub: string; children: ReactNode; step: StepKey; active: StepKey }) {
  return <section className={cx("uw-step", state)} id={`uw-${step}`} role="tabpanel" aria-labelledby={`uw-tab-${step}`} hidden={active !== step}>
    <header className="uw-step-head"><span className="uw-step-n" aria-hidden>{state === "done" ? <Icon name="check" size={14} /> : n}</span><div className="uw-step-title"><h3>{title}</h3><p className="sub">{sub}</p></div><CellChip tone={state === "done" ? "ok" : state === "warn" ? "warn" : state === "current" ? "acc" : "mut"}>{chip}</CellChip></header>
    <div className="uw-step-body">{children}</div>
  </section>;
}

export function UnderwritingFlow({ profileId, terms, termsLoading, termsActions, programSelection, onEditTerms, financing, requestedAmount, onCoveragePlan, coverageNotice, onOpenEarningsPlan, underwriting, statusLabel, saving, error, onStatusChange, onResponseRecorded, forecastEarnings, feeInfo, offer, marketplace, publication, loanId, onCreateFundingFile, canUnderwrite }: {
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
  loanId: string | null; onCreateFundingFile: () => void; canUnderwrite: boolean;
}) {
  const fileWorkspace = useFileWorkspace();
  const [active, setActive] = useState<StepKey>("terms");
  const [deliveries, setDeliveries] = useState<OfferDelivery[]>([]);
  const [achOpen, setAchOpen] = useState(false);
  const [merchantOpen, setMerchantOpen] = useState(false);
  // A decision the desk records itself, with nothing sent to the client.
  const [desk, setDesk] = useState<DeskDecisionResponse | null>(null);
  const [deskRecorded, setDeskRecorded] = useState(0);
  useEffect(() => { setActive("terms"); setDeliveries([]); setAchOpen(false); setMerchantOpen(false); setDesk(null); }, [profileId]);
  const response = useMemo(() => currentTermsDelivery(deliveries, terms), [deliveries, terms]);
  const decision = response?.item.decision_status ?? response?.item.status;
  const declined = decision === "declined";
  const accepted = underwriting?.accepted_amount != null;
  const acceptedRef = underwriting?.accepted_terms_ref ?? null;
  const termsMoved = accepted && !termsReferenceMatches(acceptedRef, terms);
  const currentAccepted = !termsMoved && decision === "accepted";
  const deskDecided = response?.item.response_channel === "desk";
  // Saved terms that were frozen by a desk decision were never handed to the client.
  const offerSent = deliveredToClient(deliveries, terms) || (Boolean(terms?.sentToClient) && !deskDecided);
  const selectedTerms = offer.termsSelection && offer.termsSelection.ref.kind !== "merchant_offer" && offer.termsSelection.ref.term_sheet_id === terms?.id ? offer.termsSelection : null;
  const deskTerms: DeskDecisionTerms | null = terms ? { kind: terms.kind, id: terms.id, version: terms.version, label: selectedTerms?.label ?? terms.label, description: selectedTerms?.description ?? null } : null;
  const canDeskDecide = canUnderwrite && !saving && Boolean(deskTerms) && !declined && !currentAccepted;
  const closed = underwriting?.underwriting_status === "closed_won";
  const stips = useClosingStipulations(profileId, accepted);
  const openStips = stips.data?.open_count ?? null;
  const readyToClose = Boolean(stips.data?.ready_to_close);
  const preview = liveFinancingPreview(financing, terms);
  const responseLabel = declined ? (deskDecided ? "Declined · desk decision" : "Client declined") : currentAccepted ? (deskDecided ? "Accepted · desk decision" : "Accepted") : termsMoved ? "Review accepted version" : offerSent ? "Awaiting client response" : "Not delivered";
  const states: Record<StepKey, StepState> = {
    terms: financing?.dirty ? "warn" : terms ? "done" : "current", offer: publication?.published ? "done" : terms ? "current" : "todo",
    accepted: declined || termsMoved ? "warn" : currentAccepted ? "done" : offerSent ? "current" : "todo",
    close: closed ? "done" : currentAccepted ? "current" : "todo",
  };
  useEffect(() => {
    if (offer.termsSelection && offer.selectedKeys.length === 0) offer.onSelectedKeys([offer.termsSelection.key]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offer.termsSelection?.key]);
  const points = underwriting?.forecast_fee_points ?? null, consulting = underwriting?.forecast_consulting_fee ?? null;
  const originationFee = underwriting?.accepted_amount != null && points != null ? underwriting.accepted_amount * points / 100 : null;
  const rail = [
    { key: "terms", title: "Client terms", summary: preview.working ? `${financing?.dirty ? "Working draft" : "Current plan"} · ${preview.pending ? "Calculating…" : preview.hasLoan ? money(preview.amount) : "No working loan"}` : terms ? `v${terms.version} · ${money(terms.amount)}${terms.ratePct != null ? ` · ${terms.ratePct}%` : ""}` : "Create the loan and preview" },
    { key: "offer", title: "Offer published", summary: publication?.label ?? "Prepare and share marketplace offer" },
    { key: "accepted", title: "Client response", summary: responseLabel },
    { key: "close", title: "Closing", summary: closed ? "Closed / funded" : currentAccepted ? (openStips == null ? "Review closing conditions" : readyToClose ? "Ready to close" : `${openStips} conditions open`) : "After the terms are accepted" },
  ] as const;
  return <div className="uw-flow">
    <div className="uw-workspace-bar"><span className="sub">One shared loan · Financials and Underwriting</span><CellChip tone={closed ? "ok" : "mut"}>{statusLabel}</CellChip></div>
    <div className="uw-rail" role="tablist" aria-label="Underwriting steps">
      {rail.map((step, i) => <button type="button" key={step.key} id={`uw-tab-${step.key}`} role="tab" aria-selected={active === step.key} aria-controls={`uw-${step.key}`} tabIndex={active === step.key ? 0 : -1} className={cx("uw-rail-step", states[step.key], active === step.key && "on")} onClick={() => setActive(step.key)} onKeyDown={event => {
        const next = event.key === "ArrowRight" ? (i + 1) % rail.length : event.key === "ArrowLeft" ? (i + rail.length - 1) % rail.length : event.key === "Home" ? 0 : event.key === "End" ? rail.length - 1 : null;
        if (next != null) { event.preventDefault(); setActive(rail[next].key); document.getElementById(`uw-tab-${rail[next].key}`)?.focus(); }
      }}><span className="uw-rail-n" aria-hidden>{states[step.key] === "done" ? <Icon name="check" size={12} /> : i + 1}</span><span className="uw-rail-text"><b>{step.title}</b><small>{step.summary}</small></span></button>)}
    </div>
    {error ? <Callout tone="bad">{error}</Callout> : null}

    <Step n={1} step="terms" active={active} title="Client terms" state={states.terms} chip={financing?.dirty ? "Working draft" : terms ? `Saved v${terms.version}` : "Not started"} sub="Preview the current loan, then open the full editor to adjust terms, collateral and closing costs.">
      {fileWorkspace && !fileWorkspace.pageMode ? <FileWorkspaceLink tool="use-of-funds">Program criteria and use of funds</FileWorkspaceLink> : programSelection}
      <div className="uw-terms-layout">
        <div className="grid g12">
          <FinancingProposalSummary value={financing ?? null} saved={underwriting?.financing} terms={terms} requestedAmount={requestedAmount} onEdit={onEditTerms} onCoverage={onCoveragePlan} />
          {!financing?.dirty ? <CoverageNotice notice={coverageNotice} onOpenPlan={onOpenEarningsPlan} /> : null}
          <div className="uw-actions">{fileWorkspace && !fileWorkspace.pageMode ? <FileWorkspaceLink tool="terms" disabled={termsLoading || saving}>Open full terms</FileWorkspaceLink> : <Btn variant="pri" onClick={onEditTerms} disabled={termsLoading || saving}><Icon name="maximize" size={14} />Open full terms</Btn>}<span className="sub">Loan terms · Amortization & risk · Collateral · Investment & costs</span></div>
          <SavedTermsDownload profileId={profileId} kind={terms?.kind ?? "application_term_sheet"} version={terms?.version} disabled={termsLoading || saving} />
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
    </Step>

    <Step n={2} step="offer" active={active} title="Offer published" state={states.offer} chip={publication?.label ?? "Not published"} sub="Prepare the investor package, review its marketplace listing, then publish and share it with members.">
      {marketplace ?? <p className="sub">Marketplace preparation is unavailable on this file.</p>}
      <p className="sub">The marketplace link opens the investor offer. Client delivery and acceptance are managed in Client response.</p>
      <div className="uw-actions"><Btn onClick={() => setActive("accepted")}>Client delivery & response<Icon name="chevR" size={14} /></Btn></div>
    </Step>

    <Step n={3} step="accepted" active={active} title="Client response" state={states.accepted} chip={responseLabel} sub="Deliver the exact terms version and record the decision, or decide on it yourself without sending.">
      {declined && deskDecided ? <Callout tone="warn"><b>Declined, recorded by the desk.</b>{response?.item.responded_at ? ` ${when(response.item.responded_at)}.` : ""} {response?.item.response_statement ?? "Nothing was sent to the client with this decision."} Edit the terms to prepare a revised offer.</Callout> : declined ? <Callout tone="warn"><b>The client declined these terms.</b>{response?.item.responded_name ? ` ${response.item.responded_name}` : ""}{response?.item.responded_at ? ` · ${when(response.item.responded_at)}` : ""}. Edit the terms to prepare a revised offer.</Callout> : termsMoved ? <Callout tone="warn">{acceptedRef ? `The recorded acceptance answers ${acceptedRef.label} v${acceptedRef.version}.` : "A legacy accepted amount has no linked terms version."} Review the accepted version before proceeding with current terms.</Callout> : currentAccepted && deskDecided ? <Callout tone="ok"><b>Accepted by desk decision.</b> {terms?.label}{response?.item.responded_at || underwriting?.accepted_at ? ` · ${when(response?.item.responded_at || underwriting?.accepted_at)}` : ""}. {response?.item.response_statement ?? "Nothing was sent to the client with this decision."}</Callout> : currentAccepted ? <Callout tone="ok"><b>Client accepted.</b> {terms?.label}{response?.item.responded_name ? ` · ${response.item.responded_name}` : ""}{response?.item.responded_at || underwriting?.accepted_at ? ` · ${when(response?.item.responded_at || underwriting?.accepted_at)}` : ""}.</Callout> : null}
      <section className="uw-delivery" aria-label="Deliver terms to client"><div className="uw-terms-actions"><strong>Client delivery</strong><CellChip tone={offerSent ? "ok" : "mut"}>{offerSent ? "Available to client" : "Not delivered"}</CellChip></div>
        <div className="uw-offer-items">{[offer.termsSelection, offer.merchantSelection].filter((item): item is OfferSelection => Boolean(item)).map(item => <label className="uw-offer-item" key={item.key}><input type="checkbox" checked={offer.selectedKeys.includes(item.key)} onChange={event => offer.onSelectedKeys(event.target.checked ? [...new Set([...offer.selectedKeys, item.key])] : offer.selectedKeys.filter(key => key !== item.key))} /><span><b>{item.label}</b><small>{item.description}</small></span></label>)}</div>
        {!terms ? <p className="sub">Save a terms version in Client terms first.</p> : null}
        <div className="uw-actions"><Btn variant="pri" disabled={!canUnderwrite || !offer.selectedKeys.length || offer.contactSuppressed || saving} onClick={offer.onCompose} title={offer.contactSuppressed ? "Direct client contact is suppressed on this file" : undefined}><Icon name="send" size={14} />{offerSent ? "Review client delivery" : "Prepare client delivery"}</Btn>{!declined && !currentAccepted ? <Btn disabled={!canDeskDecide} onClick={() => setDesk("accepted")}><Icon name="docCheck" size={14} />Decide without sending</Btn> : null}<button type="button" className="linklike" onClick={() => setMerchantOpen(value => !value)}>{merchantOpen ? "Hide processing offer" : "Processing offer (optional)"}</button></div>
        {terms && !declined && !currentAccepted ? <p className="sub">{offer.contactSuppressed ? "Direct client contact is turned off on this file, so nothing can be sent from here. You can still decide on the saved version yourself." : "You do not have to send the terms to move on: approve the saved version yourself, or record a decision that reached you another way. Nothing goes to the client."}</p> : null}
        {merchantOpen ? <div className="uw-sub">{offer.merchantStrip}</div> : null}
      </section>
      <OfferDeliveryHistory key={profileId} profileId={profileId} refreshKey={`${offer.receipt?.id ?? ""}:${deskRecorded}`} expanded responseActions canRecordResponse={canUnderwrite && !saving} onRead={setDeliveries} onResponseRecorded={onResponseRecorded} />
      <p className="sub">For an email or phone decision, record the response against the exact term sheet the client received. Send any revised terms for a new decision.</p>
      {currentAccepted && <Btn variant="pri" onClick={() => setActive("close")}>{closed ? "Review funded closing" : "Continue to closing"}</Btn>}
    </Step>

    <Step n={4} step="close" active={active} title="Closing" state={states.close} chip={closed ? "Closed / funded" : !currentAccepted ? "Awaiting acceptance" : readyToClose ? "Ready to close" : `${openStips ?? "—"} conditions open`} sub="Review conditions, fee collection and the funding file before recording the closing outcome.">
      {!currentAccepted ? <Callout tone="mut">Confirm acceptance of the current terms in Client response before closing.{canDeskDecide ? <> If the client is not being asked, <button type="button" className="linklike" onClick={() => setDesk("accepted")}>decide without sending</button>.</> : null}</Callout> : null}
      <ClosingStipulationsPanel profileId={profileId} canEdit={canUnderwrite && currentAccepted} onOpenEconomics={() => setActive("accepted")} />
      {terms && <CoverageClosingPanel active={active === "close"} key={`${profileId}/${terms.id}/${terms.version}`}
        profileId={profileId} kind={terms.kind} termSheetId={terms.id} version={terms.version}
        canEdit={canUnderwrite} disabled={saving || Boolean(financing?.dirty)} showDecision={false} onSaved={onResponseRecorded} />}
      {accepted ? <>
        <div className="uw-accept-grid"><div><span className="sub">{feeInfo.label || "Origination fee"}{points != null ? ` · ${points}%` : ""}</span><strong>{money(originationFee)}</strong></div><div><span className="sub">Consulting fee</span><strong>{money(consulting ?? 0)}</strong></div><div><span className="sub">Accepted-basis earnings</span><strong>{money(forecastEarnings)}</strong></div></div>
        {feeInfo.reviewRequired ? <Callout tone="bad">{feeInfo.reviewReason || "The proposed fees require review."}</Callout> : null}
        <div className="uw-actions"><Btn size="sm" onClick={() => setAchOpen(value => !value)}>{achOpen ? "Hide fee collection" : "Fee collection (ACH)"}</Btn>{fileWorkspace && !fileWorkspace.pageMode ? <FileWorkspaceLink tool="terms">Review costs in full terms</FileWorkspaceLink> : <Btn size="sm" onClick={onEditTerms}>Review costs in full terms</Btn>}</div>
        {achOpen ? <div className="uw-sub"><FeeAllocationEditor profileId={profileId} originationFee={originationFee ?? 0} consultingFee={consulting ?? 0} compact /></div> : null}
        <div className="uw-actions">{loanId ? <a className="btn" href={`/loans/${loanId}`}>Open funding file</a> : <Btn onClick={onCreateFundingFile} disabled={saving || !canUnderwrite || !currentAccepted}>Create funding file</Btn>}{!closed && <Btn onClick={() => onStatusChange("closed_lost")} disabled={saving || !canUnderwrite}>Closed lost</Btn>}</div>
      </> : null}
    </Step>
    <DeskDecisionDrawer open={desk !== null} onClose={() => setDesk(null)} profileId={profileId} terms={deskTerms} initialResponse={desk ?? "accepted"} workingChanges={Boolean(financing?.dirty)}
      onRecorded={async () => { setDeskRecorded(count => count + 1); await onResponseRecorded?.(); }} />
  </div>;
}
