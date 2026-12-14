"use client";

import { ActionIcon } from "@/components/ds/ActionIcon";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AgreementPageStyles } from "@/components/agreements/AgreementPageStyles";
import { DisclosureRowsEditor, type DisclosureRow } from "@/components/DisclosureRowsEditor";
import { AgreementMasthead } from "./AgreementMasthead";
import { firmOwnerAgreementContinuation, OWNER_REFERRAL_AGREEMENT_URL } from "@/lib/referralAgreement";
import portal from "@/components/broker/workspace/PartnerPortal.module.css";
import { SignaturePad, type SignaturePadHandle } from "@/components/design-system/SignaturePad";
import { AddressInput, formatAddressParts } from "@/components/property/GoogleAddressInput";
import { type ContractAgreementRead, type ContractDocument, type ContractPreview, type ContractSection, useContractPreview } from "@/hooks/useApi";
import { ContractType } from "@/lib/enums.generated";

type Step = "details" | "review" | "signed";
export type ReferralOwnerContext = {
  company_id: string;
  company_name: string;
  portal_type?: "accountant" | "broker";
  platform_access_signed?: boolean;
  signer_name: string;
  signer_email: string;
  signer_title: string | null;
  company_entity_type: string | null;
  company_state_of_formation: string | null;
  company_principal_address: string | null;
  signed_at: string | null;
  contract_number: string | null;
  certificate_download_url: string | null;
  document_version: string;
};
function FirmOwnerContinue({ owner }: { owner: ReferralOwnerContext }) {
  const next = firmOwnerAgreementContinuation(owner);
  return <a className="nda-return" href={next.href}>{next.label}</a>;
}

export type ReviewedReferralAgreement = ContractPreview & { document_hash?: string };
export type ReferralAgreementSignature = {
  typed_name: string;
  esign_consent: boolean;
  signature_data_url: string;
  field_values: Record<string, unknown>;
  signer_email: string;
  company_name: string;
  company_entity_type: string;
  company_state_of_formation: string;
  company_principal_address: string;
};
type ReferralReview = {
  rendered: ReviewedReferralAgreement;
  signerName: string;
  details: Omit<ReferralAgreementSignature, "typed_name" | "esign_consent" | "signature_data_url">;
};
type FormState = {
  effectiveDate: string; companyName: string; companyEntityType: string; companyStateOfFormation: string;
  companyAddress: string; noticeAttn: string; noticeAddressLine1: string; noticeAddressLine2: string;
  noticeEmail: string; noticeCounselCopy: string; officerName: string; officerTitle: string;
};

const EMPTY_FORM: FormState = {
  effectiveDate: new Date().toISOString().slice(0, 10), companyName: "", companyEntityType: "",
  companyStateOfFormation: "", companyAddress: "", noticeAttn: "", noticeAddressLine1: "",
  noticeAddressLine2: "", noticeEmail: "", noticeCounselCopy: "", officerName: "", officerTitle: "",
};
const DISCLOSURE_LABELS: Record<string, string> = {
  schedule_a_institutional_rows: "Existing institutional relationships",
  schedule_a_other_capital_rows: "Other capital-source relationships",
  schedule_a_pending_rows: "Pending applications or discussions",
};

export function ReferralProtectionForm({
  owner,
  onRender,
  onSign,
}: {
  owner?: ReferralOwnerContext;
  onRender: (fieldValues: Record<string, unknown>) => Promise<ReviewedReferralAgreement>;
  onSign: (signature: ReferralAgreementSignature, rendered: ReviewedReferralAgreement) => Promise<ContractAgreementRead>;
}) {
  const previewQuery = useContractPreview(ContractType.REFERRAL_PROTECTION);
  const { data: preview, isLoading: previewLoading } = previewQuery;
  const pendingRender = useRef(false);
  const pendingSign = useRef(false);
  const mounted = useRef(false);
  const downloadTimer = useRef<number>();
  const [reviewing, setReviewing] = useState(false);
  const [review, setReview] = useState<ReferralReview>();
  const [receipt, setReceipt] = useState<ContractAgreementRead>();
  const signatureRef = useRef<SignaturePadHandle | null>(null);
  const agreementEndRef = useRef<HTMLDivElement | null>(null);
  const typedNameRef = useRef<HTMLInputElement | null>(null);
  const signatureWrapRef = useRef<HTMLDivElement | null>(null);
  const consentRef = useRef<HTMLInputElement | null>(null);
  const [step, setStep] = useState<Step>("details");
  const [form, setForm] = useState<FormState>(() => owner ? {
    ...EMPTY_FORM,
    companyName: owner.company_name,
    companyEntityType: owner.company_entity_type ?? "",
    companyStateOfFormation: owner.company_state_of_formation ?? "",
    companyAddress: owner.company_principal_address ?? "",
    noticeAttn: owner.signer_name,
    noticeEmail: owner.signer_email,
    officerName: owner.signer_name,
    officerTitle: owner.signer_title ?? "",
  } : EMPTY_FORM);
  const [disclosureRows, setDisclosureRows] = useState<Record<string, DisclosureRow[]>>({});
  const [noDisclosures, setNoDisclosures] = useState(false);
  const [typedName, setTypedName] = useState("");
  const [esignConsent, setEsignConsent] = useState(false);
  const [documentReviewed, setDocumentReviewed] = useState(false);
  const [signatureCaptured, setSignatureCaptured] = useState(false);
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [downloadStarted, setDownloadStarted] = useState(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      window.clearTimeout(downloadTimer.current);
    };
  }, []);

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    setError("");
  }

  const disclosureFields = useMemo(
    () => preview?.fields.filter((field) => field.field_type === "disclosure_rows") ?? [],
    [preview?.fields],
  );
  const disclosuresComplete = useMemo(() => noDisclosures || disclosureFields.every((field) =>
    rowsComplete(disclosureRows[field.name] ?? [], field.table_columns ?? []),
  ), [disclosureFields, disclosureRows, noDisclosures]);
  const requiredDetailsComplete = Boolean(
    form.effectiveDate && form.companyName.trim() && form.companyEntityType.trim() && form.companyStateOfFormation.trim() &&
    form.companyAddress.trim() && form.noticeAttn.trim() && form.noticeAddressLine1.trim() && form.noticeAddressLine2.trim() &&
    form.noticeEmail.trim() && form.officerName.trim() && form.officerTitle.trim(),
  );
  const detailsComplete = requiredDetailsComplete && disclosuresComplete;

  const fieldValues = useMemo<Record<string, unknown>>(() => ({
    referral_partner_legal_name_coverpage: form.companyName,
    referral_partner_legal_name: form.companyName,
    referral_partner_entity_type_state: [form.companyEntityType, form.companyStateOfFormation].filter(Boolean).join(", "),
    referral_partner_state_of_organization: form.companyStateOfFormation,
    referral_partner_entity_type: form.companyEntityType,
    referral_partner_principal_place_of_business: form.companyAddress,
    referral_partner_notice_name: form.companyName,
    referral_partner_notice_attn: form.noticeAttn,
    referral_partner_notice_address_line1: form.noticeAddressLine1,
    referral_partner_notice_address_line2: form.noticeAddressLine2,
    referral_partner_notice_email: form.noticeEmail,
    referral_partner_notice_counsel_copy: form.noticeCounselCopy || "N/A",
    schedule_a_certifying_officer_name: form.officerName,
    schedule_a_certifying_officer_title: form.officerTitle,
    schedule_a_certification_date: form.effectiveDate,
    effective_date: form.effectiveDate,
    counterparty_signatory_name: form.officerName,
    counterparty_signatory_title: form.officerTitle,
    ...Object.fromEntries(disclosureFields.map((field) => [field.name, noDisclosures ? [] : disclosureRows[field.name] ?? []])),
  }), [disclosureFields, disclosureRows, form, noDisclosures]);

  async function reviewAgreement() {
    if (pendingRender.current) return;
    setTouched(true);
    if (!detailsComplete) {
      setError("Complete every required field and finish any Schedule A row you started.");
      return;
    }
    const details: ReferralReview["details"] = {
      field_values: structuredClone(fieldValues),
      signer_email: owner?.signer_email ?? form.noticeEmail.trim(),
      company_name: form.companyName.trim(),
      company_entity_type: form.companyEntityType.trim(),
      company_state_of_formation: form.companyStateOfFormation.trim(),
      company_principal_address: form.companyAddress.trim(),
    };
    const signerName = form.officerName;
    pendingRender.current = true;
    setReviewing(true);
    setError("");
    try {
      const rendered = await onRender(details.field_values);
      if (!mounted.current) return;
      setReview({ rendered, signerName, details });
      setTypedName(owner ? "" : signerName);
      setEsignConsent(false);
      setDocumentReviewed(false);
      setSignatureCaptured(false);
      setStep("review");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (cause) {
      setError(errorMessage(cause, "Unable to prepare the agreement. Please try again."));
    } finally {
      pendingRender.current = false;
      setReviewing(false);
    }
  }

  useEffect(() => {
    if (step !== "review" || !agreementEndRef.current) return;
    const observer = new IntersectionObserver(
      (entries) => { if (entries.some((entry) => entry.isIntersecting)) setDocumentReviewed(true); },
      { threshold: 0.65 },
    );
    observer.observe(agreementEndRef.current);
    return () => observer.disconnect();
  }, [step, review]);

  const typedNameMatches = Boolean(review && typedName.trim() && normalizeName(typedName) === normalizeName(review.signerName));
  const signingReady = documentReviewed && typedNameMatches && signatureCaptured && esignConsent;

  async function submitAgreement() {
    if (pendingSign.current) return;
    if (!signingReady || !review) {
      setError("Complete each signing requirement shown below before submitting.");
      focusFirstMissingRequirement(
        { documentReviewed, typedNameMatches, signatureCaptured, esignConsent },
        { agreement: agreementEndRef.current, typedName: typedNameRef.current, signature: signatureWrapRef.current, consent: consentRef.current },
      );
      return;
    }
    pendingSign.current = true;
    setSubmitting(true);
    setError("");
    try {
      const agreement = await onSign({
        ...review.details,
        typed_name: typedName.trim(),
        esign_consent: true,
        signature_data_url: signatureRef.current?.getDataUrl() || "",
      }, review.rendered);
      if (!mounted.current) return;
      setReceipt(agreement);
      setStep("signed");
      window.scrollTo({ top: 0, behavior: "smooth" });
      const certificateUrl = agreement.certificate_download_url;
      if (certificateUrl) downloadTimer.current = window.setTimeout(() => {
        startDownload(certificateUrl, `${agreement.contract_number}.pdf`);
        setDownloadStarted(true);
      }, 250);
    } catch (cause) {
      setError(errorMessage(cause, "The agreement could not be signed. Your entries and signature were preserved; please try again."));
    } finally {
      pendingSign.current = false;
      setSubmitting(false);
    }
  }

  return (
    <main className={portal.theme + " nda-page"}>
      <AgreementMasthead />
      <section className="nda-shell">
        <div className="nda-intro">
          <p className="nda-eyebrow">Referral protection agreement</p>
          <h1>Referral Protection Agreement</h1>
          <p>Complete the referral partner details, disclose applicable capital relationships, review the populated agreement, and sign securely.</p>
          <div className="nda-steps" aria-label="Signing progress">
            {(["details", "review", "signed"] as Step[]).map((item, index) => (
              <div key={item} aria-current={step === item ? "step" : undefined} className={step === item ? "active" : stepIndex(step) > index ? "done" : ""}>
                <span>{stepIndex(step) > index ? "✓" : index + 1}</span>
                {item === "details" ? "Complete details" : item === "review" ? "Review agreement" : "Signed"}
              </div>
            ))}
          </div>
        </div>

        {step === "details" ? (
          <section className="nda-card" aria-labelledby="referral-details-title">
            <div className="nda-card-head"><div><span>Step 1 of 3</span><h2 id="referral-details-title">Complete details</h2></div><p>Required fields are marked through validation.</p></div>
            {owner ? (
              <p className="nda-owner-notice">Signing as <strong>{owner.signer_name}</strong> ({owner.signer_email}) for <strong>{owner.company_name}</strong>.</p>
            ) : (
              <p className="nda-owner-notice">Signing for an approved accounting firm? <a href={OWNER_REFERRAL_AGREEMENT_URL}>Open the firm owner agreement</a>.</p>
            )}
            <div className="nda-grid two">
              <Field label="Effective date" invalid={touched && !form.effectiveDate}><input type="date" value={form.effectiveDate} onChange={(event) => update("effectiveDate", event.target.value)} /></Field>
              <Field label="Referral partner legal name" invalid={touched && !form.companyName.trim()}><input value={form.companyName} readOnly={Boolean(owner)} onChange={(event) => update("companyName", event.target.value)} placeholder="Legal organization name" /></Field>
              <Field label="Entity type" invalid={touched && !form.companyEntityType.trim()}><select value={form.companyEntityType} onChange={(event) => update("companyEntityType", event.target.value)}><option value="">Select entity type</option><option>Limited liability company</option><option>Corporation</option><option>Partnership</option><option>Sole proprietorship</option><option>Individual</option><option>Other</option></select></Field>
              <Field label="State of formation" invalid={touched && !form.companyStateOfFormation.trim()}><input value={form.companyStateOfFormation} onChange={(event) => update("companyStateOfFormation", event.target.value)} placeholder="New Jersey" /></Field>
            </div>
              <AddressInput label="Principal place of business" value={form.companyAddress ? { full: form.companyAddress } : null} onChange={(next) => update("companyAddress", formatAddressParts(next))} />
            <div className="nda-divider" /><h3>Notice contact</h3>
            <div className="nda-grid two">
              <Field label="Attention" invalid={touched && !form.noticeAttn.trim()}><input value={form.noticeAttn} onChange={(event) => update("noticeAttn", event.target.value)} placeholder="Contact name or department" /></Field>
              <Field label="Notice email" invalid={touched && !form.noticeEmail.trim()}><input type="email" value={form.noticeEmail} onChange={(event) => update("noticeEmail", event.target.value)} placeholder="name@company.com" /></Field>
              <AddressInput
                label="Notice address"
                value={{ street: form.noticeAddressLine1, city: form.noticeAddressLine2 }}
                onChange={(next) => {
                  update("noticeAddressLine1", next.street ?? "");
                  update("noticeAddressLine2", [next.city, next.state, next.zip].filter(Boolean).join(" "));
                }}
              />
              <Field label="Counsel copy (optional)"><input value={form.noticeCounselCopy} onChange={(event) => update("noticeCounselCopy", event.target.value)} placeholder="Counsel name and email, if applicable" /></Field>
            </div>
            <div className="nda-divider" /><h3>Authorized signer and Schedule A certifying officer</h3>
            <div className="nda-grid two">
              <Field label="Full legal name" invalid={touched && !form.officerName.trim()}><input value={form.officerName} readOnly={Boolean(owner)} onChange={(event) => update("officerName", event.target.value)} /></Field>
              <Field label="Title" invalid={touched && !form.officerTitle.trim()}><input value={form.officerTitle} onChange={(event) => update("officerTitle", event.target.value)} /></Field>
            </div>
            <div className="nda-divider" />
            <div className="nda-section-title">
              <div><p className="nda-eyebrow">Schedule A</p><h3>Existing capital relationships</h3></div>
              <p>Disclose applicable institutional, capital-source, and pending relationships. Do not include account credentials.</p>
            </div>
            <div className="nda-warning"><strong>Do not enter sensitive banking data.</strong> Never include account numbers, routing numbers, passwords, or credentials.</div>
            <label className="nda-check">
              <input type="checkbox" checked={noDisclosures} onChange={(event) => { setNoDisclosures(event.target.checked); if (event.target.checked) setDisclosureRows({}); }} />
              <span><strong>No Schedule A relationships to disclose</strong><small>This option is exclusive and clears any rows below.</small></span>
            </label>
            {!noDisclosures ? disclosureFields.map((field) => (
              <div className="nda-disclosure-group" key={field.name}>
                <div className="nda-disclosure-label">{DISCLOSURE_LABELS[field.name] ?? field.label}</div>
                <div className={touched && !rowsComplete(disclosureRows[field.name] ?? [], field.table_columns ?? []) ? "nda-table invalid" : "nda-table"}>
                  <DisclosureRowsEditor
                    columns={field.table_columns ?? []}
                    rows={disclosureRows[field.name] ?? []}
                    onChange={(rows) => setDisclosureRows((current) => ({ ...current, [field.name]: rows }))}
                    addLabel={`Add ${singularLabel(DISCLOSURE_LABELS[field.name] ?? field.label)}`}
                  />
                </div>
              </div>
            )) : null}
            {error ? <div className="nda-error" role="alert">{error}</div> : null}
            {owner && previewQuery.isError ? <p role="alert" className="nda-error">The agreement could not be loaded. <button type="button" onClick={() => void previewQuery.refetch()}>Try again</button></p> : null}
            <button className="nda-primary" type="button" onClick={reviewAgreement} disabled={reviewing || previewLoading || Boolean(owner && !preview)}>
              {reviewing ? "Preparing agreement..." : "Review populated agreement"}
            </button>
          </section>
        ) : null}

        {step === "review" ? (
          <section className="nda-review" aria-labelledby="referral-review-title">
            <div className="nda-review-head">
              <div><span>Step 2 of 3</span><h2 id="referral-review-title">Review the complete agreement</h2></div>
              <ActionIcon icon={"pencil"} label="Edit details" type="button" disabled={submitting} onClick={() => { if (pendingSign.current) return; setStep("details"); setError(""); setDocumentReviewed(false); }} />
            </div>
            <DocumentView document={review?.rendered.document} />
            <div ref={agreementEndRef} className="nda-document-end" tabIndex={-1}>
              <span aria-hidden="true">✓</span><div><strong>End of agreement</strong><small>Continue below to complete the electronic signature.</small></div>
            </div>
            <div className="nda-sign-card">
              <div className="nda-company-signature">
                <p className="nda-eyebrow">Qualified Commercial LLC</p>
                <div className="nda-standing-signature">Jonathan Franco</div>
                <small>Authorized Executive · Standing company signature</small>
              </div>
              <Field label="Type your full legal name">
                <input ref={typedNameRef} value={typedName} aria-invalid={Boolean(typedName) && !typedNameMatches} onChange={(event) => { setTypedName(event.target.value); setError(""); }} />
              </Field>
              {!typedNameMatches && typedName ? <p className="nda-inline-error">Enter the same full legal name shown in the agreement.</p> : null}
              <div ref={signatureWrapRef} className={signatureCaptured ? "nda-signature-wrap complete" : "nda-signature-wrap"} tabIndex={-1}>
                <div><strong>Draw your signature</strong><button type="button" onClick={() => signatureRef.current?.clear()}>Clear</button></div>
                <SignaturePad ref={signatureRef} width={760} height={190} ariaLabel="Draw your legally binding signature" onSignatureChange={setSignatureCaptured} />
              </div>
              <label className="nda-check">
                <input ref={consentRef} type="checkbox" checked={esignConsent} onChange={(event) => { setEsignConsent(event.target.checked); setError(""); }} />
                <span><strong>I consent to electronic records and signatures under the U.S. E-SIGN Act and UETA.</strong><small>I reviewed the populated agreement, intend my typed and drawn signatures to be legally binding, and consent to receive the signed PDF by email.</small></span>
              </label>
              {error ? <div className="nda-error" role="alert">{error}</div> : null}
            </div>
            <div className="nda-sign-dock" aria-label="Agreement signing requirements">
              <div className="nda-requirements">
                <Requirement ready={documentReviewed} label="Agreement reviewed" onClick={() => agreementEndRef.current?.scrollIntoView({ behavior: "smooth", block: "center" })} />
                <Requirement ready={typedNameMatches} label="Typed name matches" onClick={() => typedNameRef.current?.focus()} />
                <Requirement ready={signatureCaptured} label="Signature captured" onClick={() => signatureWrapRef.current?.scrollIntoView({ behavior: "smooth", block: "center" })} />
                <Requirement ready={esignConsent} label="E-SIGN/UETA accepted" onClick={() => consentRef.current?.focus()} />
              </div>
              {error ? <div className="nda-dock-error" role="alert">{error}</div> : null}
              <button className="nda-primary" type="button" onClick={submitAgreement} disabled={!signingReady || submitting}>
                {submitting ? "Creating your signed PDF..." : "Sign and complete agreement"}
              </button>
            </div>
          </section>
        ) : null}

        {step === "signed" && receipt ? (
          <section className="nda-card nda-complete" aria-labelledby="referral-signed-title">
            <div className="nda-complete-mark">✓</div>
            <p className="nda-eyebrow">Execution complete</p>
            <h2 id="referral-signed-title">Agreement signed</h2>
            <p>Your executed agreement is recorded as <strong>{receipt.contract_number}</strong>. {receipt.email_delivery_status === "sent" ? <>A signed PDF has been sent to <strong>{review?.details.signer_email}</strong>.</> : <>Email delivery was unavailable, but the signed PDF remains available below.</>}</p>
            {downloadStarted ? <p className="nda-download-note">Your signed PDF download has started automatically.</p> : null}
            {receipt.certificate_download_url ? <ActionIcon icon={"download"} label="Download signed PDF" className="nda-primary" href={receipt.certificate_download_url} download={`${receipt.contract_number}.pdf`} /> : null}
            {owner ? <FirmOwnerContinue owner={owner} /> : null}
          </section>
        ) : null}
      </section>
      <AgreementPageStyles />
    </main>
  );
}

function Field({ label, invalid = false, children }: { label: string; invalid?: boolean; children: ReactNode }) {
  return <label className={invalid ? "nda-field invalid" : "nda-field"}><span>{label}</span>{children}</label>;
}

function DocumentView({ document }: { document?: ContractDocument }) {
  if (!document) return <div className="nda-document">Preparing the populated agreement...</div>;
  return (
    <article className="nda-document">
      {document.party_facing_notice ? <div className="nda-doc-notice">{document.party_facing_notice}</div> : null}
      <h2>{document.title}</h2>
      {document.preamble.map((paragraph, index) => <p key={`p-${index}`}>{paragraph}</p>)}
      {document.sections.map((section) => <DocumentSection key={section.heading} section={section} />)}
    </article>
  );
}

function DocumentSection({ section }: { section: ContractSection }) {
  return (
    <section className="nda-doc-section">
      <h3>{section.heading}</h3>
      {section.paragraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
      {section.columns && section.rows ? (
        <div className="nda-doc-table-wrap"><table><thead><tr>{section.columns.map((column) => <th key={column}>{column}</th>)}</tr></thead><tbody>{section.rows.map((row, index) => <tr key={index}>{row.map((cell, cellIndex) => <td key={cellIndex}>{cell}</td>)}</tr>)}</tbody></table></div>
      ) : null}
    </section>
  );
}

function Requirement({ ready, label, onClick }: { ready: boolean; label: string; onClick: () => void }) {
  return <button type="button" className={ready ? "ready" : "missing"} onClick={onClick}><span aria-hidden="true">{ready ? "✓" : "!"}</span>{label}</button>;
}

function rowsComplete(rows: DisclosureRow[], columns: { key: string }[]) {
  return rows.every((row) => columns.every((column) => String(row[column.key] ?? "").trim()));
}
function singularLabel(label: string) { return label.replace(/relationships$/i, "relationship").replace(/applications or discussions$/i, "application or discussion"); }
function normalizeName(value: string) { return value.trim().replace(/\s+/g, " ").toLocaleLowerCase(); }
function stepIndex(step: Step) { return step === "details" ? 0 : step === "review" ? 1 : 2; }
function errorMessage(cause: unknown, fallback: string) { return cause instanceof Error && cause.message ? cause.message : fallback; }

function startDownload(url: string, filename: string) {
  const anchor = document.createElement("a");
  anchor.href = url; anchor.download = filename; anchor.rel = "noreferrer"; anchor.style.display = "none";
  document.body.appendChild(anchor); anchor.click(); anchor.remove();
}

function focusFirstMissingRequirement(
  status: { documentReviewed: boolean; typedNameMatches: boolean; signatureCaptured: boolean; esignConsent: boolean },
  refs: { agreement: HTMLElement | null; typedName: HTMLInputElement | null; signature: HTMLElement | null; consent: HTMLInputElement | null },
) {
  if (!status.documentReviewed) return refs.agreement?.scrollIntoView({ behavior: "smooth", block: "center" });
  if (!status.typedNameMatches) return refs.typedName?.focus();
  if (!status.signatureCaptured) return refs.signature?.scrollIntoView({ behavior: "smooth", block: "center" });
  if (!status.esignConsent) refs.consent?.focus();
}
