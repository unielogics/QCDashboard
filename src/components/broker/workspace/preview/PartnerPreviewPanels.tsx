"use client";

import { partnerMoney, type PartnerPayout } from "@/lib/partnerWorkspace";
import { PartnerPayoutStatus } from "../PartnerPayoutStatus";
import workspace from "../PartnerWorkspace.module.css";
import styles from "./PartnerPreviewPanels.module.css";

export { PartnerPreviewNewFile } from "./PartnerPreviewIntake";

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
