"use client";

import Link from "next/link";
import { PartnerEarningsView } from "@/components/broker/workspace/PartnerEarningsView";
import { usePartnerFirmWorkspace } from "@/hooks/usePartnerRead";
import styles from "@/components/broker/workspace/PartnerPortal.module.css";

export default function PartnerEarningsPage() {
  const workspace = usePartnerFirmWorkspace();
  if (workspace.checking) return <p role="status">Checking your firm workspace…</p>;
  if (!workspace.eligible) return <p>This firm workspace is available to eligible partners. <Link href="/pipeline">Open your existing pipeline</Link></p>;
  return <div className={styles.theme + " " + styles.container + " " + styles.content}>
    <PartnerEarningsView key={workspace.identity} />
  </div>;
}
