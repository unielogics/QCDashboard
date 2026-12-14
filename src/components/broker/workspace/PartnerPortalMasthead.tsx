import type { ReactNode } from "react";
import Link from "next/link";
import { QCMark } from "@/components/QCMark";
import { Icon } from "@/components/design-system/Icon";
import styles from "./PartnerPortal.module.css";

export function PartnerPortalMasthead({
  firm,
  portal,
  filesHref,
  homeHref = filesHref,
  newFileHref,
  paymentsHref,
  current,
  actions,
  welcome,
  utility,
  workspace = false,
  showFiles = true,
  showFirmInNavigation = true,
}: {
  firm?: string;
  portal: string;
  filesHref?: string;
  homeHref?: string;
  newFileHref?: string;
  paymentsHref?: string;
  current: "files" | "payments" | null;
  actions?: ReactNode;
  welcome?: { firstName?: string; verified?: boolean };
  utility?: ReactNode;
  workspace?: boolean;
  showFiles?: boolean;
  showFirmInNavigation?: boolean;
}) {
  const brand = <>
    <span className={styles.brandIdentity}>
      <span aria-hidden="true"><QCMark size={34} /></span>
      Qualified Commercial
    </span>
    <span className={styles.tag + " " + styles.neutral}>{portal}</span>
  </>;
  return (
    <header className={[styles.masthead, workspace && styles.workspaceMasthead, workspace && styles.theme].filter(Boolean).join(" ")}>
      {(welcome || utility) && (
        <div className={styles.previewStrip}>
          <div className={styles.container + " " + styles.previewBar}>
            {welcome && <div className={styles.welcome}>
              <span>Welcome back{welcome.firstName ? ", " + welcome.firstName : ""}</span>
              {firm && <>
                <span aria-hidden="true">·</span>
                <strong>{firm}</strong>
                {welcome.verified && <span className={styles.verifiedFirm} role="img" aria-label="Verified firm" title="Verified firm">
                  <Icon name="check" size={12} aria-hidden="true" />
                </span>}
              </>}
            </div>}
            {utility && <div className={styles.previewUtility}>{utility}</div>}
          </div>
        </div>
      )}
      <div className={styles.container + " " + styles.navigation}>
        {homeHref ? <Link className={styles.brand} href={homeHref}>{brand}</Link> : <span className={styles.brand}>{brand}</span>}
        {(showFiles && filesHref || paymentsHref) && <nav className={styles.links} aria-label="Partner workspace">
          {showFiles && filesHref && <Link href={filesHref} aria-current={current === "files" ? "page" : undefined}>My files</Link>}
          {paymentsHref && <Link href={paymentsHref} aria-current={current === "payments" ? "page" : undefined}>My payments</Link>}
        </nav>}
        {(newFileHref || showFirmInNavigation && firm || actions) && <div className={styles.mastheadDetails}>
          {newFileHref ? <Link className={styles.primary} href={newFileHref}>
            <Icon name="plus" size={16} aria-hidden="true" />
            New file
          </Link> : showFirmInNavigation && firm && <span className={styles.firm}>{firm}</span>}
          {actions}
        </div>}
      </div>
    </header>
  );
}
