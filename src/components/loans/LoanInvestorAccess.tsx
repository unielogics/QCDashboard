"use client";

import { ActionIcon } from "@/components/ds/ActionIcon";
import { useRef, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Btn, Callout, CellChip, Input, Loading, Panel, Select, Sub } from "@/components/ds";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { useCpMembers } from "@/hooks/useCapitalPartners";
import { Role } from "@/lib/enums.generated";
import { calendarDate } from "@/lib/loanServicing";
import { investorEligibility, investorLoanAdminPath, type LoanInvestorAccess } from "@/lib/investorLoanAccess";
import styles from "@/app/loans/servicing.module.css";

export function LoanInvestorAccess({ loanId }: { loanId: string }) {
  const user = useCurrentUser();
  const enabled = user.authReady !== false && user.data?.role === Role.SUPER_ADMIN;
  // Reset form state with the identity as well as the exact funded loan.
  return enabled ? <AccessEditor key={`${user.authScope ?? user.data?.id}:${loanId}`} loanId={loanId} scope={user.authScope ?? user.data?.id ?? ""} /> : null;
}

function AccessEditor({ loanId, scope }: { loanId: string; scope: string }) {
  const api = useAuthedApi();
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const lock = useRef(false);
  const base = investorLoanAdminPath(loanId);
  const members = useCpMembers({ q: search }, { authScope: scope, enabled: true });
  const assignments = useQuery({
    queryKey: ["loan-investor-access", scope, loanId],
    queryFn: ({ signal }) => api<{ items: LoanInvestorAccess[] }>(base + "/investors", { signal }),
    retry: false,
  });
  const assigned = assignments.data?.items.filter(item => item.assigned) ?? [];
  const member = members.data?.find(item => item.id === selected);
  const alreadyAssigned = assigned.some(item => item.member_id === selected);

  async function save(memberId: string, active: boolean) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(""); setNotice("");
    try {
      const result = await api<LoanInvestorAccess>(`${base}/investors/${encodeURIComponent(memberId)}`, { method: "PUT", body: JSON.stringify({ active }) });
      setNotice(active ? `${result.name || result.email} assigned to this loan.${result.cleared ? "" : " Access starts after marketplace approval and the waiting period."}` : "Investor access removed. Existing document links expire within 60 seconds.");
      if (active) setSelected("");
      const refreshed = await assignments.refetch();
      if (refreshed.isError) setError("The access change was saved. Refresh the access list before making another change.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Investor access could not be updated. Refresh the list to check its current state.");
    } finally { lock.current = false; setBusy(false); }
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (member && member.status !== "suspended" && !alreadyAssigned && !assignments.isError) void save(member.id, true);
  }

  return <div className={styles.stack}>
    <Panel title="Investor access" sub="View-only access for existing marketplace members">
      <p className="sub">Assigned investors can view this funded loan’s status, payments, credits and shared investor documents. Approval and the marketplace waiting period still apply.</p>
      <form className={styles.form} onSubmit={submit} aria-label="Assign an investor to this loan">
        <label>Find a marketplace investor<Input value={search} maxLength={180} placeholder="Search name or email" disabled={busy} onChange={event => { setSearch(event.target.value); setSelected(""); }} /></label>
        {members.isError ? <div role="alert"><Callout tone="bad">Marketplace members could not be loaded. <Btn type="button" size="sm" onClick={() => void members.refetch()}>Retry member lookup</Btn></Callout></div> : null}
        <label>Investor<Select aria-label="Investor" value={selected} disabled={busy || members.isPending || members.isError} onChange={event => setSelected(event.target.value)}>
          <option value="">{members.isPending ? "Loading marketplace members…" : "Choose an existing member"}</option>
          {members.data?.map(item => <option key={item.id} value={item.id} disabled={item.status === "suspended" || assigned.some(access => access.member_id === item.id)}>
            {item.display_name || item.name || item.email} · {item.email} · {item.status === "suspended" ? "Suspended" : assigned.some(access => access.member_id === item.id) ? "Already assigned" : item.gate?.cleared ? "Cleared" : item.status.replaceAll("_", " ")}
          </option>)}
        </Select></label>
        {member && <Sub>{investorEligibility(member.status, member.gate?.cleared ?? false)}{member.gate?.waiting_period_ends_at && !member.gate.cleared ? ` · waiting period ends ${calendarDate(member.gate.waiting_period_ends_at)}` : ""}</Sub>}
        {members.data?.length === 0 && <Sub>No marketplace members match this search.</Sub>}
        <div><Btn type="submit" variant="pri" disabled={busy || !member || member.status === "suspended" || alreadyAssigned || assignments.isPending || assignments.isError || members.isError}>{busy ? "Updating access…" : "Assign investor"}</Btn></div>
      </form>
    </Panel>
    <Panel title="Assigned investors" sub="Each investor sees the same loan and shared document set">
      {assignments.isPending ? <Loading>Loading investor assignments.</Loading> : assignments.isError ? <div role="alert"><Callout tone="bad">Investor assignments could not be loaded. <Btn size="sm" onClick={() => void assignments.refetch()}>Retry access list</Btn></Callout></div>
        : assigned.length ? <div className={styles.resources}>{assigned.map(item => <div key={item.member_id} className={styles.resource}>
          <span><b>{item.name || item.email}</b><small>{item.email}</small><small>{investorEligibility(item.status, item.cleared)}{item.granted_at ? ` · assigned ${calendarDate(item.granted_at)}` : ""}</small></span>
          <div className={styles.actions}><CellChip tone={item.cleared ? "ok" : item.status === "suspended" ? "bad" : "warn"}>{item.cleared ? "Active" : "Blocked"}</CellChip><ActionIcon icon="x" label={`Remove access for ${item.name || item.email}`} disabled={busy} onClick={() => void save(item.member_id, false)} /></div>
        </div>)}</div> : <Sub>No investors are assigned to this loan.</Sub>}
    </Panel>
    {error && <div role="alert"><Callout tone="bad">{error}</Callout></div>}
    {notice && <p role="status">{notice}</p>}
  </div>;
}
