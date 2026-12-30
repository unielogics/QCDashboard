"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { ClientAccessDrawer } from "@/components/settings/ClientAccessDrawer";
import type { ClientAccessDirectoryRow } from "@/lib/types";
import { type LoanAccessContext } from "./customerAccessDraft";
import s from "./CustomerAccess.module.css";

export type LoanCustomerAccess = {
  facility_id: string;
  loan_status: string;
  loan_portal_enabled: boolean;
  customers: { subject: ClientAccessDirectoryRow; product_enabled: boolean; facility_enabled: boolean; can_open_loan: boolean }[];
  guidance: string | null;
};

const loginLabel: Record<string, string> = {
  active: "Active login", invited: "Invitation pending", suspended: "Login suspended",
  invite_failed: "Invitation failed", no_login: "No login", passcode: "PIN / code only",
};

export function CustomerAccess({ id, userId, onInstructions }: { id: string; userId: string; onInstructions?: () => void }) {
  const operator = useCurrentUser();
  const api = useAuthedApi();
  const allowed = operator.data?.id === userId && operator.data.role === "super_admin" && operator.data.account_status === "active";
  const lookup = useQuery({
    // Existing settings mutations invalidate this prefix, keeping both views in sync.
    queryKey: ["client-access", "loan", operator.authScope, userId, id],
    queryFn: () => api<LoanCustomerAccess>(`/admin/client-access/loans/${id}`),
    enabled: allowed && Boolean(id), refetchOnMount: "always",
  });
  const [selected, setSelected] = useState<{ subject: ClientAccessDirectoryRow; context: LoanAccessContext } | null>(null);
  useEffect(() => setSelected(null), [id, userId, operator.authScope]);
  if (!allowed) return null;
  const data = lookup.data?.facility_id === id ? lookup.data : undefined;
  const open = (subject: ClientAccessDirectoryRow, intent: LoanAccessContext["intent"]) => setSelected({ subject,
    context: { facilityId: id, label: `Loan ${id.slice(0, 8)}`, intent } });
  return <section className={s.panel} aria-label="Customer portal access">
    <div className={s.heading}><div><h2>Customer portal access</h2><p>Manage the linked customer’s login and access to this loan.</p></div>
      <div className={s.actions}>
        {onInstructions && <button type="button" className={s.secondary} onClick={onInstructions}>Wire &amp; ACH instructions</button>}
        <button type="button" className={s.secondary} disabled={lookup.isFetching} onClick={() => void lookup.refetch()}>
          {lookup.isFetching ? "Refreshing…" : "Refresh access"}
        </button>
      </div>
    </div>
    {lookup.error ? <div className={s.notice} role="alert">Couldn’t verify customer access. Refresh before making changes.</div>
      : !data ? <p role="status">Loading linked accounts…</p> : <>
        {!data.loan_portal_enabled && <div className={s.notice}>Customer portal service is disabled. Saved grants can be configured, but customers cannot enter until the service is enabled.</div>}
        {data.guidance && <div className={s.notice}>{data.guidance} <Link href="/settings?section=client_access">Open account settings</Link></div>}
        {data.customers.map(customer => {
          const subject = customer.subject;
          const suspended = subject.account_status === "suspended";
          const assigned = customer.product_enabled && customer.facility_enabled;
          return <article className={s.customer} key={`${subject.subject_kind}:${subject.subject_id}`}>
            <div className={s.identity}><div><h3>{subject.client_name}</h3><p>{subject.email || "No email on file"}</p></div>
              <span className={customer.can_open_loan ? s.enabled : s.status}>{customer.can_open_loan ? "Can open this loan" : "Customer access unavailable"}</span>
            </div>
            <dl className={s.facts}>
              <div><dt>Login</dt><dd>{loginLabel[subject.login_state] ?? subject.login_state}</dd></div>
              <div><dt>Loans workspace</dt><dd>{customer.product_enabled ? "Enabled" : "Not enabled"}</dd></div>
              <div><dt>This loan</dt><dd>{customer.facility_enabled ? "Assigned" : "Not assigned"}</dd></div>
            </dl>
            {suspended && <p className={s.hint}>The account is suspended. Review its login status in Manage access before restoring customer access.</p>}
            {!subject.user_id && <p className={s.hint}>Confirm the recipient in the existing invitation flow. This creates a login with only the workspaces and loans you select.</p>}
            {subject.user_id && ["invited", "invite_failed"].includes(subject.login_state) && <p className={s.hint}>The customer must finish signing in. Manage access includes the existing resend invitation action.</p>}
            <div className={s.actions}>
              {!suspended && <button type="button" className={assigned ? s.secondary : s.primary} disabled={lookup.isFetching || !!lookup.error}
                onClick={() => open(subject, assigned ? "revoke" : "grant")}>
                {!subject.user_id ? "Invite with loan access" : assigned ? "Disable this loan" : "Enable this loan"}
              </button>}
              <button type="button" className={s.secondary} disabled={lookup.isFetching || !!lookup.error} onClick={() => open(subject, "manage")}>Manage access</button>
            </div>
          </article>;
        })}
      </>}
    <p className={s.hint}>Changes use account settings, require review and a reason, and appear in the user’s access history.</p>
    <ClientAccessDrawer row={selected?.context.facilityId === id ? selected.subject : null} loanContext={selected?.context} onClose={() => { setSelected(null); void lookup.refetch(); }} />
  </section>;
}
