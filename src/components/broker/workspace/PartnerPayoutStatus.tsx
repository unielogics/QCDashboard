import { partnerDate, type PartnerEarning } from "@/lib/partnerWorkspace";
import styles from "./PartnerWorkspace.module.css";

export function PartnerPayoutStatus({ payout }: { payout?: PartnerEarning["payout"] }) {
  if (!payout) return <span className={styles.muted}>No campaign payout schedule</span>;
  return <div className={styles.payout} aria-label="Payout status"><strong>{payout.status === "due" ? "Due for payment" : payout.status === "scheduled" ? "Scheduled" : payout.status === "paid" ? "Paid" : "Held"}</strong>{payout.due_on ? <small>Due {partnerDate(payout.due_on)}</small> : null}{payout.verified_closing_on ? <small>Verified closing / funding {partnerDate(payout.verified_closing_on)}</small> : null}{payout.hold_reasons.length ? <details><summary>Why held · {payout.hold_reasons.length}</summary><ul>{payout.hold_reasons.map((reason, index) => <li key={index}>{reason.replaceAll("_", " ")}</li>)}</ul></details> : null}</div>;
}
