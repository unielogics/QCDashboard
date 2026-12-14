"use client";

import { useState } from "react";
import Link from "next/link";
import { Btn, Field, Input } from "@/components/ds";
import { ActionIcon } from "@/components/ds/ActionIcon";
import { WorkspaceTabs } from "@/components/ds/WorkspaceTabs";
import { formatEin, normalizeEin } from "@/lib/fileEin";
import { PartnerIntakeStart, partnerPacketFileTypes } from "../PartnerIntakeStart";
import draft from "../PartnerApplicationDraft.module.css";
import styles from "./PartnerPreviewPanels.module.css";

const sampleEin = "12-3456789";
const sampleCompany = "Harborline Supply Co., LLC";
const categories = [
  { key: "bank", name: "Bank statements", detail: "Last six months, one per month", target: 6, files: ["Jun", "Jul", "Aug", "Sep", "Oct", "Nov"].map(month => `Statement_${month}-2026.pdf`) },
  { key: "businessTax", name: "Business tax returns", detail: "Most recent two filed years", target: 2, files: ["1120S_2025_filed.pdf", "1120S_2024.pdf"] },
  { key: "debt", name: "Debt schedule", detail: "Current schedule", target: 1, files: ["Debt_schedule.xlsx"] },
  { key: "pfs", name: "Personal financial statement", detail: "Owner or guarantor", target: 1, files: ["Personal_financial_statement.pdf"] },
  { key: "personalTax", name: "Personal tax return", detail: "Most recent filed return", target: 1, files: ["1040_2025.pdf"] },
  { key: "other", name: "Other documents", detail: "Additional supporting documents", target: 0, files: [] },
] as const;

type Category = typeof categories[number]["key"];
type SampleDocument = { name: string; category: Category };
const samplePacket: SampleDocument[] = categories.flatMap(category => category.files.map(name => ({ name, category: category.key })));
const sampleApplications = [
  { name: "SBA 7(a) loan", keys: ["bank", "businessTax", "debt", "pfs", "personalTax"], other: ["2023 business tax return", "year-to-date P&L"] },
  { name: "Working capital line of credit", keys: ["bank", "businessTax", "debt"], other: [] },
  { name: "Term loan", keys: ["bank", "businessTax", "debt", "pfs", "personalTax"], other: [] },
  { name: "Equipment financing", keys: ["bank", "businessTax", "debt"], other: ["equipment quote or invoice"] },
] as const;

const companyFields = [
  ["Legal name", sampleCompany], ["Business address", "1840 Industrial Pkwy, Suite 200, Tacoma, WA 98421"],
  ["NAICS code", "423840"], ["Industry", "Industrial supplies merchant wholesalers"],
  ["Years in business", "10 years"], ["Entity type", "Limited liability company"],
  ["State of formation", "Washington"], ["Registration status", "Active"],
] as const;
const financeSections = [
  { id: "cash", title: "Cash flow", source: "Six sample bank statements", values: [["Average monthly deposits", "$184,320"], ["Average daily balance", "$61,455"], ["NSF and overdraft events", "1"]] },
  { id: "tax", title: "Tax returns", source: "Sample Form 1120-S, 2025 and 2024", values: [] },
  { id: "debt", title: "Debt", source: "Sample debt schedule", values: [["Total outstanding", "$412,600"], ["Monthly debt service", "$9,845"], ["Open obligations", "4"]] },
  { id: "guarantor", title: "Guarantor", source: "Sample personal financial statement and Form 1040", values: [["Name", "Sample owner"], ["Net worth", "$1,284,000"], ["Adjusted gross income", "$246,310"]] },
] as const;

const taxComparison = [
  ["Gross receipts", "$2,214,880", "$1,963,415", "+12.8%"],
  ["Cost of goods sold", "$1,402,115", "$1,251,300", "+12.1%"],
  ["Ordinary income", "$187,226", "$141,980", "+31.9%"],
];

export function PartnerPreviewNewFile({ filesHref = "?account=cpa" }: { filesHref?: string }) {
  const [step, setStep] = useState("start");
  const [ein, setEin] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [staged, setStaged] = useState<File[]>([]);
  const [documents, setDocuments] = useState<SampleDocument[]>([]);
  const [match, setMatch] = useState<"idle" | "found" | "none">("idle");
  const [started, setStarted] = useState(false);
  const [fromSamplePacket, setFromSamplePacket] = useState(false);
  const [decisions, setDecisions] = useState<Record<string, "approve" | "skip">>({});
  const [approved, setApproved] = useState<string[]>([]);
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [consentReviewed, setConsentReviewed] = useState(false);

  const programs = sampleApplications.map(program => ({
    name: program.name,
    missing: [
      ...categories.filter(category => program.keys.some(key => key === category.key) &&
        documents.filter(document => document.category === category.key).length < category.target).map(category => category.name.toLowerCase()),
      ...program.other,
    ],
  }));
  const ready = programs.filter(program => program.missing.length === 0);
  const companyReviewed = Object.keys(decisions).length === companyFields.length;
  const contactReady = phone.replace(/\D/g, "").length >= 10 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const completed = Number(companyReviewed) + approved.length + Number(contactReady) + Number(consentReviewed);

  function addDocuments(incoming: SampleDocument[]) {
    setDocuments(existing => Array.from(new Map([...existing, ...incoming].map(document => [document.name, document])).values()));
    setApproved([]);
  }

  function startSample() {
    addDocuments(samplePacket);
    setFromSamplePacket(true);
    enterDocuments(sampleEin);
  }

  function enterDocuments(enteredEin: string) {
    const matchFound = normalizeEin(enteredEin) === normalizeEin(sampleEin) || normalizeEin(enteredEin) === "000006789";
    if (enteredEin !== ein || matchFound !== (match === "found")) {
      setBusinessName(matchFound ? sampleCompany : "");
      setDecisions({});
    }
    setEin(enteredEin);
    setMatch(matchFound ? "found" : enteredEin ? "none" : "idle");
    setStarted(true);
    chooseStep("documents");
  }

  function selectStartFiles(files: File[]) {
    const removed = staged.filter(file => !files.some(next => next.name === file.name)).map(file => file.name);
    if (removed.length) setDocuments(current => current.filter(item => !removed.includes(item.name)));
    const added = files.filter(file => !staged.some(previous => previous.name === file.name));
    if (added.length) addDocuments(added.map(file => ({ name: file.name, category: "other" })));
    setStaged(files);
  }

  function moveDocument(name: string, category: Category) {
    setDocuments(current => current.map(item => item.name === name ? { ...item, category } : item));
    setApproved([]);
  }

  function chooseStep(next: string) {
    if (step === "submitted") return;
    setStep(next);
    window.scrollTo({ top: 0 });
  }

  function confirmSection(id: string, checked: boolean) {
    setApproved(current => checked ? [...current.filter(value => value !== id), id] : current.filter(value => value !== id));
  }

  return (
    <section className={styles.panel} aria-label="New file preview">
      <WorkspaceTabs id="sample-funding-file" label="Funding file progress" variant="intake" value={step} onChange={chooseStep} tabs={[
        { value: "start", label: "Start", disabled: step === "submitted" },
        { value: "documents", label: "Documents", disabled: !started || step === "submitted" },
        { value: "review", label: "Review and contact", disabled: !started || step === "submitted" },
        { value: "submitted", label: "Submitted", disabled: step !== "submitted" },
      ]} />
      <div role="tabpanel" id={`sample-funding-file-panel-${step}`} aria-labelledby={`sample-funding-file-tab-${step}`} className={styles.panel}>
        {step === "start" ? <PartnerIntakeStart ein={ein} files={staged} onEin={value => { setEin(value); setFromSamplePacket(false); }} onFiles={selectStartFiles}
          onContinue={enterDocuments} onSample={startSample} advanceOnEntry /> : null}
        {step === "documents" ? (
          <>
            <div className={styles.summaryHeader}>
              <div><small>Step 2 of 3</small><h1>Documents</h1></div>
              {businessName || formatEin(ein) ? <span className={styles.companyBadge}>{[businessName, formatEin(ein) && `EIN ${formatEin(ein)}`].filter(Boolean).join(" · ")}{fromSamplePacket && documents.some(document => document.name === "1120S_2025_filed.pdf" && document.category === "businessTax") ? <small>Read from 1120S_2025_filed.pdf</small> : match === "found" ? <small>Sample business match</small> : null}</span> : null}
            </div>
            <div className={styles.toolbar}><h2>Applications these files can complete</h2><span>{ready.length} of {programs.length} ready in this sample</span></div>
            <ul className={styles.programs}>
              {programs.map((program, index) => <li key={program.name} data-ready={!program.missing.length}>
                <div className={styles.toolbar}><span className={styles.stepNumber}>{index + 1}</span><small>{program.missing.length ? "Needs more" : "Can complete"}</small></div>
                <strong>{program.name}</strong>
                <p>{program.missing.length ? `Still needs: ${program.missing.join(", ")}.` : "The sample packet has the required documents."}</p>
              </li>)}
            </ul>
            <div className={styles.card}>
              <div className={styles.drop} onDragOver={event => event.preventDefault()} onDrop={event => {
                event.preventDefault(); addDocuments(Array.from(event.dataTransfer.files).map(file => ({ name: file.name, category: "other" })));
              }}>
                <strong>Drop files anywhere in this box</strong>
                <p>Drag a file to another category or choose the category beside its name.</p>
                <input type="file" className={draft.uploadInput} aria-label="Browse preview documents" accept={partnerPacketFileTypes} multiple onChange={event => {
                  addDocuments(Array.from(event.target.files || []).map(file => ({ name: file.name, category: "other" }))); event.target.value = "";
                }} />
              </div>
              {categories.map(category => {
                const items = documents.filter(document => document.category === category.key);
                return <section key={category.key} className={styles.category} onDragOver={event => event.preventDefault()} onDrop={event => {
                  const fileName = event.dataTransfer.getData("text/x-funding-document");
                  if (fileName) { event.preventDefault(); moveDocument(fileName, category.key); }
                }}>
                  <div className={styles.toolbar}><div><h3>{category.name}</h3><p>{category.detail}</p></div><small>{category.target ? `${items.length} of ${category.target}` : items.length}</small></div>
                  {items.length ? <ul className={styles.previewFileList}>{items.map(document => <li key={document.name} draggable onDragStart={event => {
                    event.dataTransfer.setData("text/x-funding-document", document.name);
                    event.dataTransfer.effectAllowed = "move";
                  }}>
                    <span>{document.name}</span>
                    <select aria-label={`Category for ${document.name}`} value={document.category} onChange={event => moveDocument(document.name, event.target.value as Category)}>
                      {categories.map(option => <option key={option.key} value={option.key}>{option.name}</option>)}
                    </select>
                    <ActionIcon icon="x" label={`Remove ${document.name}`} onClick={() => {
                      setDocuments(current => current.filter(item => item.name !== document.name));
                      setStaged(current => current.filter(file => file.name !== document.name));
                      setApproved([]);
                    }} />
                  </li>)}</ul> : null}
                </section>;
              })}
              <div className={styles.actions}><Btn onClick={() => addDocuments(samplePacket)}>Add sample documents</Btn></div>
            </div>
            <div className={styles.previewFooter}><Btn onClick={() => chooseStep("start")}>Back</Btn><Btn variant="pri" onClick={() => chooseStep("review")}>Continue to review</Btn></div>
          </>
        ) : null}
        {step === "review" ? (
          <>
            <div className={styles.summaryHeader}><div><small>Step 3 of 3</small><h1>Review the file, then add a contact</h1></div></div>
            <div className={styles.reviewGrid}>
              <div className={styles.panel}>
                <section className={styles.card} id="sample-review-business">
                  <div className={styles.toolbar}><div><h2>1. Business</h2><p>Sample business record · {Object.keys(decisions).length} of {companyFields.length} reviewed</p></div>
                    <Btn onClick={() => setDecisions(Object.fromEntries(companyFields.map(([label]) => [label, "approve"] as const)))}>Approve all</Btn>
                  </div>
                  <div className={styles.einBand}><span>EIN / TIN</span><strong>{formatEin(ein) || "Not entered"}</strong></div>
                  {match !== "found" ? <Field label="Legal business name"><Input aria-label="Legal business name" value={businessName} onChange={event => { setBusinessName(event.target.value); setDecisions({}); }} /></Field> : null}
                  <ul className={styles.companyFacts}>
                    {companyFields.map(([label, original], index) => {
                      const value = index === 0 ? businessName : match === "found" ? original : "";
                      return <li key={label}>
                        <div><small>{label}</small><strong>{value || "Not supplied"}</strong></div>
                        <div className={styles.actions}>
                          <Btn aria-label={`Approve ${label}`} aria-pressed={decisions[label] === "approve"} onClick={() => setDecisions(current => ({ ...current, [label]: "approve" }))}>Approve</Btn>
                          <Btn aria-label={`Skip ${label}`} aria-pressed={decisions[label] === "skip"} onClick={() => setDecisions(current => ({ ...current, [label]: "skip" }))}>Skip</Btn>
                        </div>
                      </li>;
                    })}
                  </ul>
                </section>
                {financeSections.map((section, index) => {
                  const sourceCategories: Record<string, Category[]> = { cash: ["bank"], tax: ["businessTax"], debt: ["debt"], guarantor: ["pfs", "personalTax"] };
                  const sampleSources = samplePacket.filter(document => sourceCategories[section.id].includes(document.category));
                  const hasSampleSources = sampleSources.every(source => documents.some(document => document.name === source.name && document.category === source.category));
                  return <section className={styles.card} id={`sample-review-${section.id}`} key={section.id}>
                    <div className={styles.toolbar}><div><h2>{index + 2}. {section.title}</h2><p>{hasSampleSources ? section.source : "Add the documents for this section to see a sample summary."}</p></div>
                      <label className={styles.confirm}><input type="checkbox" checked={approved.includes(section.id)} onChange={event => confirmSection(section.id, event.target.checked)} /> Confirm {section.title.toLowerCase()}</label>
                    </div>
                    {hasSampleSources ? section.id === "tax" ? <div className={styles.taxTable}><table><thead><tr>{["Line", "2025", "2024", "Change"].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead><tbody>
                      {taxComparison.map(([title, ...values]) => <tr key={title}><th scope="row">{title}</th>{values.map((value, column) => <td key={column}>{value}</td>)}</tr>)}
                    </tbody></table></div> : <dl className={styles.facts}>
                      {section.values.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
                    </dl> : null}
                  </section>;
                })}
                <section className={styles.card} id="sample-review-contact">
                  <div className={styles.toolbar}><h2>6. Client contact</h2><Btn onClick={() => { setPhone("2065550148"); setEmail("sample@example.test"); }}>Use sample contact</Btn></div>
                  <div className={draft.grid}>
                    <Field label="Phone number"><Input aria-label="Phone number" type="tel" value={phone} onChange={event => setPhone(event.target.value)} /></Field>
                    <Field label="Email"><Input aria-label="Email" type="email" value={email} onChange={event => setEmail(event.target.value)} /></Field>
                  </div>
                </section>
                <section className={styles.card} id="sample-review-authorization">
                  <h2>7. Client authorization</h2>
                  <label className={styles.confirm}><input type="checkbox" checked={consentReviewed} onChange={event => setConsentReviewed(event.target.checked)} /> Confirm the authorization recorded for this sample file.</label>
                </section>
              </div>
              <aside className={styles.checklist} aria-label="Review checklist">
                <div className={styles.toolbar}><strong>Review checklist</strong><span>{completed} of 7</span></div>
                <progress value={completed} max={7} aria-label="Review sections completed" />
                <a href="#sample-review-business">Business</a>
                {financeSections.map(section => <a key={section.id} href={`#sample-review-${section.id}`}>{section.title}</a>)}
                <a href="#sample-review-contact">Client contact</a><a href="#sample-review-authorization">Client authorization</a>
                <Btn onClick={() => {
                  setDecisions(Object.fromEntries(companyFields.map(([label]) => [label, "approve"] as const)));
                  setApproved(financeSections.map(section => section.id));
                }}>Confirm all sample data</Btn>
                {ready.length ? <p>Ready in this sample · {ready.map(program => program.name).join(", ")}</p> : null}
              </aside>
            </div>
            <div className={styles.previewFooter}>
              <Btn onClick={() => chooseStep("documents")}>Back</Btn>
              <span>Sample only</span>
              <Btn variant="pri" disabled={completed !== 7 || !businessName.trim()} onClick={() => chooseStep("submitted")}>Submit sample file</Btn>
            </div>
          </>
        ) : null}
        {step === "submitted" ? (
          <section className={styles.card}>
            <h1>Sample file submitted</h1>
            <p>{businessName || sampleCompany} · {documents.length} documents in the sample packet.</p>
            <p>This receipt is for the sample workspace.</p>
            <Link className="btn pri" href={filesHref}>Return to My files</Link>
          </section>
        ) : null}
      </div>
    </section>
  );
}
