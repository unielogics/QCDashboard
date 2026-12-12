"use client";

import { useState } from "react";
import { Icon } from "@/components/design-system/Icon";
import { Btn, Callout, CellChip } from "@/components/ds";
import { partnerMoney, type PartnerPayout } from "@/lib/partnerWorkspace";
import { PartnerPayoutStatus } from "../PartnerPayoutStatus";
import workspace from "../PartnerWorkspace.module.css";
import styles from "./PartnerPreviewPanels.module.css";

const steps = ["Client authorization", "Business & EIN", "Documents", "Review and submit"];

const sampleDocuments = [
  { name: "Example business tax return.pdf", kind: "Business tax return" },
  { name: "Example operating statements.pdf", kind: "Bank statements" },
  { name: "Example profit and loss.pdf", kind: "Profit and loss statement" },
];

export function PartnerPreviewNewFile() {
  const [step, setStep] = useState(0);
  const [docsLoaded, setDocsLoaded] = useState(false);
  const [matched, setMatched] = useState(false);

  return (
    <section className={styles.panel} aria-labelledby="preview-intake-heading">
      <h1 id="preview-intake-heading">New file</h1>
      <ol className={styles.steps} aria-label="File intake steps">
        {steps.map((label, index) => (
          <li key={label} aria-current={step === index ? "step" : undefined}>
            {label}
          </li>
        ))}
      </ol>
      {step === 0 && (
        <div className={styles.card}>
          <h2>Record client authorization</h2>
          <p>Confirm the intended client and record their existing permission for the document use, recipients and purpose. Tax documents require specific tax-information permission.</p>
          <Btn variant="pri" onClick={() => setStep(1)}>Use sample authorization</Btn>
        </div>
      )}
      {step === 1 && (
        <div className={styles.card}>
          <h2>Find the business by EIN</h2>
          <dl className={styles.facts}><div><dt>Business EIN</dt><dd>00-0006789</dd></div></dl>
          <p>The preparer confirms permission before requesting the match.</p>
          <Btn variant="pri" onClick={() => setMatched(true)} disabled={matched}>Show sample Middesk match</Btn>
          {matched ? <p role="status">Harborline Supply Co., LLC · Suggested match for review</p> : null}
          <div className={styles.actions}>
            <Btn onClick={() => setStep(0)}>Back</Btn>
            <Btn variant="pri" onClick={() => setStep(2)}>Continue to documents</Btn>
          </div>
        </div>
      )}
      {step === 2 && (
        <div className={styles.card}>
          <h2>Add documents</h2>
          <div className={styles.drop} onDragOver={event => event.preventDefault()} onDrop={event => event.preventDefault()}>
            <Icon name="vault" size={24} />
            <strong>Drop documents or a ZIP</strong>
            <p>Load a sample packet to see how the portal organizes documents.</p>
            <Btn variant="pri" onClick={() => setDocsLoaded(true)} disabled={docsLoaded}>Load sample documents</Btn>
          </div>
          {docsLoaded && (
            <ul className={styles.documents} aria-label="Sample documents">
              {sampleDocuments.map(document => (
                <li key={document.name}>
                  <strong>{document.name}</strong>
                  <span>{document.kind}</span>
                  <CellChip tone="ok">Received</CellChip>
                </li>
              ))}
            </ul>
          )}
          <div className={styles.actions}>
            <Btn onClick={() => setStep(1)}>Back</Btn>
            <Btn variant="pri" onClick={() => setStep(3)} disabled={!docsLoaded}>Review sample file</Btn>
          </div>
        </div>
      )}
      {step === 3 && (
        <div className={styles.card}>
          <h2>Review the prepared file</h2>
          <dl className={styles.facts}>
            <div><dt>Legal business name</dt><dd>Harborline Supply Co., LLC</dd><dd>Sample business tax return · page 1</dd></div>
            <div><dt>EIN</dt><dd>••-•••6789</dd><dd>Sample business identifier</dd></div>
            <div><dt>Funding request</dt><dd>Preparer input required</dd><dd>Confirm funding purpose and amount</dd></div>
          </dl>
          <Callout tone="mut">The live workspace requires review and confirmation before submitting to QC. Submission is disabled in preview.</Callout>
          <div className={styles.actions}>
            <Btn onClick={() => setStep(2)}>Back</Btn>
            <Btn variant="pri" disabled>Submit to QC</Btn>
          </div>
        </div>
      )}
    </section>
  );
}

const samplePayments = [
  { file: "Harborline Supply Co., LLC", projected: 125000, earned: 0, paid: 0,
    payout: { status: "held", due_on: null, verified_closing_on: null, hold_reasons: ["awaiting_verified_funding"] } },
  { file: "Lakeshore Fabrication, Inc.", projected: 90000, earned: 90000, paid: 90000,
    payout: { status: "paid", due_on: "2026-11-27", verified_closing_on: "2026-11-23", hold_reasons: [] } },
] satisfies { file: string; projected: number; earned: number; paid: number; payout: PartnerPayout }[];

const paymentColumns = [
  { key: "projected", label: "Projected", note: "Estimated compensation" },
  { key: "earned", label: "Earned", note: "Recorded under the agreement" },
  { key: "paid", label: "Paid", note: "Recorded settlements" },
] as const;

export function PartnerPreviewPayments({ account }: { account: "cpa" | "broker" }) {
  return (
    <section className={styles.panel} aria-labelledby="preview-payments-heading">
      <h1 id="preview-payments-heading">My payments</h1>
      <p className={styles.muted}>Example compensation for a firm. All amounts are illustrative.</p>
      <div className={workspace.earnings}>
        {paymentColumns.map(({ key, label, note }) => (
          <div key={key}>
            <span>{label}</span>
            <strong>{partnerMoney(samplePayments.reduce((total, row) => total + row[key], 0), true)}</strong>
            <small>{note}</small>
          </div>
        ))}
      </div>
      <p className={styles.muted}>
        {account === "cpa"
          ? "Tax-season campaign payouts are scheduled three U.S. banking business days after verified closing, once funding is confirmed and applicable holds are resolved."
          : "Broker agency compensation and payout timing follow the applicable signed agreement and any approved file terms."}
      </p>
      <div className={workspace.tableWrap}>
        <table>
          <caption className={styles.caption}>Example file earnings</caption>
          <thead>
            <tr><th scope="col">Business</th>{paymentColumns.map(({ key, label }) => <th key={key} scope="col">{label}</th>)}<th scope="col">Payout</th></tr>
          </thead>
          <tbody>
            {samplePayments.map(row => (
              <tr key={row.file}>
                <th scope="row">{row.file}</th>
                {paymentColumns.map(({ key }) => <td key={key}>{partnerMoney(row[key], true)}</td>)}
                <td>{account === "cpa" ? <PartnerPayoutStatus payout={row.payout} /> : row.paid ? "Paid" : "Awaiting funding"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
