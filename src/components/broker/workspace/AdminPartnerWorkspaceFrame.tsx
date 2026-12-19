"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useAuthedApi } from "@/hooks/useApi";
import {
  adminPartnerAccounts,
  adminPartnerWorkspaceHref,
  type AdminPartnerWorkspaceAccount,
  type AdminPartnerWorkspacePanelName,
} from "@/lib/adminPartnerWorkspace";
import { PartnerPortalMasthead } from "./PartnerPortalMasthead";
import portalStyles from "./PartnerPortal.module.css";
import styles from "./AdminPartnerWorkspaceFrame.module.css";

export type AdminPartnerWorkspaceFirm = {
  id: string;
  name: string;
  portal_type: "accountant" | "broker" | "partner";
  can_start: boolean;
  verified: boolean;
};

export type AdminPartnerWorkspacePanelProps = {
  firm: AdminPartnerWorkspaceFirm;
  account: AdminPartnerWorkspaceAccount;
  panel: AdminPartnerWorkspacePanelName;
  filesHref: string;
  newFileHref: string;
  paymentsHref: string;
};

export function AdminPartnerWorkspaceFrame({
  account,
  panel,
  selectedId,
  authScope,
  firstName,
  children,
}: {
  account: AdminPartnerWorkspaceAccount;
  panel: AdminPartnerWorkspacePanelName;
  selectedId: string | null;
  authScope: string;
  firstName?: string;
  children: (context: AdminPartnerWorkspacePanelProps) => ReactNode;
}) {
  const api = useAuthedApi();
  const router = useRouter();
  const [selected, setSelected] = useState("");
  const accountInfo = adminPartnerAccounts[account === "cpa" ? 0 : 1];
  const companies = useQuery({
    queryKey: ["admin-partner-workspace", authScope, accountInfo.portalType, "companies"],
    queryFn: ({ signal }) => api<{ items: AdminPartnerWorkspaceFirm[] }>(
      "/partner-workspace/admin/companies?portal_type=" + accountInfo.portalType, { signal },
    ),
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  const firms = companies.isError ? [] : (companies.data?.items ?? []).filter(
    firm => firm.portal_type === accountInfo.portalType,
  );
  const firm = firms.find(firm => firm.id === selectedId);
  const selectHref = adminPartnerWorkspaceHref(account);
  const filesHref = firm && adminPartnerWorkspaceHref(account, { firmId: firm.id, panel: "files" });
  const newFileHref = firm && adminPartnerWorkspaceHref(account, { firmId: firm.id, panel: "new" });
  const paymentsHref = firm && adminPartnerWorkspaceHref(account, { firmId: firm.id, panel: "payments" });
  const homeHref = firm ? adminPartnerWorkspaceHref(account, { firmId: firm.id }) : selectHref;

  return (
    <div className={portalStyles.theme + " " + styles.shell}>
      <PartnerPortalMasthead
        firm={firm?.name}
        portal={accountInfo.portal}
        homeHref={homeHref}
        filesHref={filesHref}
        newFileHref={firm?.can_start ? newFileHref : undefined}
        paymentsHref={paymentsHref}
        current={panel === "new" ? null : panel}
        showFirmInNavigation={false}
        welcome={{ firstName, verified: firm?.verified === true }}
        utility={<>
          <span>Super Admin view</span>
          {firm && <Link href={selectHref}>Change firm</Link>}
          <Link href="/">Return to admin</Link>
        </>}
      />
      {firm && filesHref && newFileHref && paymentsHref ? (
        <div key={JSON.stringify([authScope, firm.id])}>
          {children({ firm, account, panel, filesHref, newFileHref, paymentsHref })}
        </div>
      ) : (
        <main className={portalStyles.container + " " + portalStyles.content}>
          <section className={styles.chooser} aria-labelledby="partner-firm-heading">
            <h1 id="partner-firm-heading">Choose a firm</h1>
            <nav aria-label="Partner account type" className={styles.accountTypes}>
              {adminPartnerAccounts.map(item =>
                <Link key={item.account} href={adminPartnerWorkspaceHref(item.account)}
                  aria-current={account === item.account ? "page" : undefined}>{item.label}</Link>,
              )}
            </nav>
            {companies.isError ? (
              <>
                <p role="alert">Could not load firms. Check your access and try again.</p>
                <button className={portalStyles.primary} type="button" onClick={() => void companies.refetch()}>Try again</button>
              </>
            ) : companies.isPending ? <p role="status">Loading firms…</p>
              : firms.length === 0 ? <div className={styles.selectFirm}>
                <p>No firms are available for this account type.</p>
                <Link className={portalStyles.primary} href="/settings?section=access">Set up a firm in People &amp; access</Link>
              </div>
              : (
                <form className={styles.selectFirm} onSubmit={event => {
                  event.preventDefault();
                  if (firms.some(firm => firm.id === selected)) {
                    router.push(adminPartnerWorkspaceHref(account, { firmId: selected, panel }));
                  }
                }}>
                  {selectedId && <p role="status">This firm is unavailable in the selected account type.</p>}
                  <label htmlFor="admin-partner-firm">Firm</label>
                  <select id="admin-partner-firm" value={selected} onChange={event => setSelected(event.target.value)}>
                    <option value="">Select a firm</option>
                    {firms.map(firm => <option value={firm.id} key={firm.id}>{firm.name}</option>)}
                  </select>
                  <button className={portalStyles.primary} type="submit" disabled={!selected}>Open workspace</button>
                </form>
              )}
          </section>
        </main>
      )}
    </div>
  );
}
