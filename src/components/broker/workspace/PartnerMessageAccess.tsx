"use client";
import type { ReactNode } from "react";
import { Btn } from "@/components/ds";
import { usePartnerRead } from "@/hooks/usePartnerRead";
import styles from "./PartnerWorkspace.module.css";
export function PartnerMessageAccess({ profileId, onAuthorization, children }: { profileId: string | null; onAuthorization: () => void; children: ReactNode }) {
  const authority = usePartnerRead<{ active_scopes: string[] }>(`/application-profiles/${encodeURIComponent(profileId ?? "none")}/partner-authority`, Boolean(profileId), profileId ?? "none");
  if (!authority.data?.active_scopes.includes("view_financial_documents")) return <section className={styles.section}><h3>Private team messages</h3><p>Confirm current client authorization before opening this file’s financial discussions.</p><div className={styles.actions}><Btn onClick={onAuthorization}>Review client authorization</Btn></div></section>;
  return <>{children}</>;
}
