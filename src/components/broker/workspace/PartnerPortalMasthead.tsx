import type { ReactNode } from "react";
import Link from "next/link";
import { QCMark } from "@/components/QCMark";
import styles from "./PartnerPortal.module.css";

export function PartnerPortalMasthead({
  firm,
  portal,
  filesHref,
  paymentsHref,
  current,
  actions,
  workspace = false,
  showFiles = true,
}: {
  firm: string;
  portal: string;
  filesHref: string;
  paymentsHref: string;
  current: "files" | "payments" | null;
  actions?: ReactNode;
  workspace?: boolean;
  showFiles?: boolean;
}) {
  return (
    <header className={[styles.masthead, workspace && styles.workspaceMasthead, workspace && styles.theme].filter(Boolean).join(" ")}>
      <div className={styles.container + " " + styles.navigation}>
        <Link className={styles.brand} href={filesHref}>
          <span className={styles.brandIdentity}>
            <span aria-hidden="true"><QCMark size={34} /></span>
            Qualified Commercial
          </span>
          <span className={styles.tag + " " + styles.neutral}>{portal}</span>
        </Link>
        <nav className={styles.links} aria-label="Partner workspace">
          {showFiles ? <Link href={filesHref} aria-current={current === "files" ? "page" : undefined}>My files</Link> : null}
          <Link href={paymentsHref} aria-current={current === "payments" ? "page" : undefined}>My payments</Link>
        </nav>
        <div className={styles.mastheadDetails}>
          <span className={styles.firm}>{firm}</span>
          {actions}
        </div>
      </div>
    </header>
  );
}
