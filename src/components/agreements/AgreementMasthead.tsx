import Link from "next/link";
import { QCMark } from "@/components/QCMark";
import portal from "@/components/broker/workspace/PartnerPortal.module.css";
import styles from "./AgreementPortal.module.css";

export function AgreementMasthead() {
  return (
    <header className={portal.theme + " " + styles.masthead}>
      <div className={portal.container + " " + styles.headerRow}>
        <Link href="/agreement" className={styles.brand}>
          <span aria-hidden="true"><QCMark size={34} /></span>
          <span>Qualified Commercial</span>
          <span className={styles.portalLabel}>Agreement portal</span>
        </Link>
      </div>
    </header>
  );
}
