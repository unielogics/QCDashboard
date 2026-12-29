"use client";

import { useEffect, useRef, useState } from "react";
import { Btn, CellChip, IconBtn, Input, Panel, PinRowButton, Select, Table, TableWorkspace, Td, Tr } from "@/components/ds";
import { Icon } from "@/components/design-system/Icon";
import { InviteMemberDialog } from "@/components/InviteMemberDialog";
import { useClientAccessDirectory, useCurrentUser, useReferralCompanies, useUsers } from "@/hooks/useApi";
import { CONSOLE_LABELS, OPERATOR_CONSOLE_ROLES } from "@/lib/consoles";
import { Role } from "@/lib/enums.generated";
import { isReferralPartner, roleAccessProfile } from "@/lib/roleAccess";
import { usePinnedRows } from "@/lib/tablePinning";
import { teamPartnerWorkspace } from "@/lib/teamPartnerAccess";
import type { ClientAccessDirectoryRow, OperatorAccountAccessType, UserRow } from "@/lib/types";
import { ClientAccessDrawer } from "./ClientAccessDrawer";
import { accessLabel, clientAccessRowId, formatDate, labelize, LOGIN_TONE, passcodeSummary } from "./clientAccessLabels";
import { TeamMemberDrawer } from "./TeamMemberDrawer";
import styles from "./PeopleAccessSection.module.css";

type PersonType = "all" | "client" | "team";
type Subject = Pick<ClientAccessDirectoryRow, "subject_kind" | "subject_id">;
type Props = { initialClientId?: string | null; initialLoginId?: string | null; initialType?: PersonType };
const teamId = (user: UserRow) => user.id;

function Rights({ values, suspended }: { values: string[]; suspended: boolean }) {
  return <div className={styles.chips}>
    {values.length ? values.map(key => <CellChip key={key} tone={suspended ? "mut" : "acc"}>
      {CONSOLE_LABELS[key as OperatorAccountAccessType] ?? labelize(key)}
    </CellChip>) : <span className="sub">No rights</span>}
  </div>;
}

function teamLogin(user: UserRow) {
  return user.account_status === "suspended" ? "suspended" : user.login_state || "not_invited";
}

function matchesRights(user: UserRow, selected: string) {
  if (selected === "all") return true;
  const rights = user.account_types;
  if (selected === "none") return rights.length === 0;
  if (selected === "both") return rights.includes("funding") && rights.includes("audit");
  if (selected === "field_desk" || selected === "capital") return rights.includes(selected);
  return rights.length === 1 && rights[0] === selected;
}

function TeamDocuments({ user, partner }: { user: UserRow; partner: boolean }) {
  const status = user.acknowledgment_status;
  return <div className={styles.chips}>
    {partner && (user.platform_access_signed_at
      ? <CellChip tone="ok">PAA signed {formatDate(user.platform_access_signed_at)}</CellChip>
      : <CellChip tone="warn">PAA missing</CellChip>)}
    {status === "current" && <CellChip tone="ok">Accepted {formatDate(user.acknowledged_at ?? null)}</CellChip>}
    {status === "missing" && <CellChip tone="warn">Missing</CellChip>}
    {status === "out_of_date" && <CellChip tone="warn">Out of date</CellChip>}
    {status === "not_asked" && <CellChip>Not asked</CellChip>}
  </div>;
}

export function PeopleAccessSection(props: Props) {
  const { data: me } = useCurrentUser();
  if (me?.role !== Role.SUPER_ADMIN || me.account_status !== "active") return null;
  return <Directory key={me.id} {...props} adminId={me.id} />;
}

function Directory({ initialClientId, initialLoginId, initialType = "all", adminId }: Props & { adminId: string }) {
  const [type, setType] = useState<PersonType>(initialClientId || initialLoginId ? "client" : initialType);
  const filters = useRef<HTMLDivElement>(null);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [source, setSource] = useState("all");
  const [login, setLogin] = useState("all");
  const [rights, setRights] = useState("all");
  const [page, setPage] = useState(1);
  const [memberId, setMemberId] = useState<string | null>(null);
  const [subject, setSubject] = useState<Subject | null>(() => {
    const id = initialClientId || initialLoginId;
    return id && /^[a-zA-Z0-9_-]+$/.test(id) ? { subject_kind: initialClientId ? "client" : "user", subject_id: id } : null;
  });
  const [inviteOpen, setInviteOpen] = useState(false);
  const staff = useUsers();
  const { data: companies = [] } = useReferralCompanies();
  const companyById = new Map(companies.map(company => [company.id, company]));
  const showClients = type !== "team" && rights !== "field_desk" && rights !== "capital" && login !== "not_invited";
  const showTeam = type !== "client" && source === "all" && login !== "passcode" && login !== "no_login";
  const directory = useClientAccessDirectory(
    { q: query, source, login_state: login, account_type: rights, page, page_size: 50 },
    { enabled: showClients },
  );
  useEffect(() => {
    if (search.trim() === query) return;
    const timer = setTimeout(() => { setQuery(search.trim()); setPage(1); }, 220);
    return () => clearTimeout(timer);
  }, [search, query]);

  // The two sources have independent permissions and IDs. A client must
  // never be edited through a team endpoint, even with an older users API.
  const members = (staff.data ?? []).filter(user => OPERATOR_CONSOLE_ROLES.has(user.role) || user.role === Role.CAPITAL_PARTNER);
  const selected = members.find(user => user.id === memberId);
  function workspace(user: UserRow) {
    const company = user.referral_partner_company_id && companyById.get(user.referral_partner_company_id);
    return teamPartnerWorkspace(user.role, user.partner_portal_type ?? (company ? company.portal_type : undefined));
  }
  const matchingTeam = showTeam ? members.filter(user => {
    if (login !== "all" && teamLogin(user) !== login) return false;
    if (!matchesRights(user, rights)) return false;
    const profile = workspace(user) ?? roleAccessProfile(user.role);
    return !query || [user.name, user.email, user.phone, user.id, profile.label, profile.workspace,
      user.referral_partner_company_name].join(" ").toLowerCase().includes(query.toLowerCase());
  }) : [];
  const teamPins = usePinnedRows({ rows: matchingTeam, getId: teamId, storageKey: "settings:operator-team:" + adminId });
  const clientPins = usePinnedRows({
    rows: showClients ? directory.data?.items ?? [] : [],
    getId: clientAccessRowId, storageKey: "settings:client-access:" + adminId,
  });
  const clients = showClients ? directory.data?.total ?? 0 : 0;
  const total = clients + matchingTeam.length;
  const pages = Math.max(1, Math.ceil(clients / (directory.data?.page_size ?? 50)));
  const pending = (showTeam && staff.isLoading) || (showClients && directory.isLoading);
  const failed = (showTeam && staff.isError) || (showClients && directory.isError);
  const filtered = search || type !== "all" || source !== "all" || login !== "all" || rights !== "all";
  function clear() {
    setType("all"); setSearch(""); setQuery(""); setSource("all"); setLogin("all"); setRights("all"); setPage(1);
  }
  function actions(name: string, pinned: boolean, pin: () => void, manage: () => void) {
    return <Td className={styles.actions}><div>
      <PinRowButton label={name} pinned={pinned} onToggle={pin} />
      <IconBtn aria-label={"Manage " + name} title={"Manage " + name} onClick={manage}><Icon name="chevR" size={14} /></IconBtn>
    </div></Td>;
  }
  return <>
    <Panel className={styles.panel} title="People & access" noPad
      sub={pending ? "Loading…" : failed ? "Partial results" : total + (total === 1 ? " person" : " people")}
      actions={<div className={styles.chips}>
        <Btn onClick={() => { clear(); setType("client"); filters.current?.querySelector("input")?.focus(); }}>
          <Icon name="search" size={14} /> Find client
        </Btn>
        <Btn variant="pri" onClick={() => setInviteOpen(true)}><Icon name="plus" size={14} /> Invite team member</Btn>
      </div>}>
      <div ref={filters} className={styles.filters} role="search" aria-label="Filter people">
        <Input aria-label="Search people" type="search" placeholder="Name, email, business, phone or file ID" maxLength={200}
          value={search} onChange={e => setSearch(e.target.value)} />
        <Select aria-label="Person type" value={type} onChange={e => {
          setType(e.target.value as PersonType); setPage(1); setSource("all");
          if (["passcode", "no_login", "not_invited"].includes(login)) setLogin("all");
          if (["field_desk", "capital"].includes(rights)) setRights("all");
        }}>
          <option value="all">All people</option><option value="client">Clients</option><option value="team">Team</option>
        </Select>
        <Select aria-label="Access rights" value={rights} onChange={e => { setRights(e.target.value); setPage(1); }}>
          <option value="all">All rights</option><option value="funding">Funding only</option>
          <option value="audit">Audit only</option><option value="both">Funding + Audit</option><option value="loans">Loans enabled</option>
          {type !== "client" && <><option value="field_desk">Field Desk</option><option value="capital">Capital Partners</option></>}
          <option value="none">No rights</option>
        </Select>
        <Select aria-label="Login status" value={login} onChange={e => { setLogin(e.target.value); setPage(1); }}>
          <option value="all">All login states</option><option value="active">Active</option>
          <option value="invited">Invited</option><option value="invite_failed">Invite failed</option><option value="suspended">Suspended</option>
          {type !== "team" && <><option value="no_login">No login</option><option value="passcode">PIN or email code</option></>}
          {type !== "client" && <option value="not_invited">Not invited</option>}
        </Select>
        {type !== "team" && <Select aria-label="Origin" value={source} onChange={e => { setSource(e.target.value); setPage(1); }}>
          <option value="all">All origins</option>
          {[...new Set([...(directory.data?.sources ?? []), ...(source === "all" ? [] : [source])])].map(value =>
            <option key={value} value={value}>{labelize(value)}</option>)}
        </Select>}
        {filtered && <Btn size="sm" onClick={clear}>Clear filters</Btn>}
      </div>
      {type === "client" && <div className={styles.hint}>Select a client to grant Funding, Audit or Loans access. For a client without a login, you can review and send an invitation here.</div>}
      {showTeam && staff.isError && <div role="alert" className="panel-b">Could not load the team. <Btn size="sm" onClick={() => void staff.refetch()}>Retry team</Btn></div>}
      {showClients && directory.isError && <div role="alert" className="panel-b">Could not load clients. <Btn size="sm" onClick={() => void directory.refetch()}>Retry clients</Btn></div>}
      <TableWorkspace title="People & access" ariaLabel="People & access directory" className="table-workspace--embedded"
        footer={pages > 1 || page > 1 ? <div className={styles.pages}>
          <span>Page {page} of {pages}</span><Btn size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Btn>
          <Btn size="sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Btn>
        </div> : undefined}>
        <Table className={styles.table} caption="People & access" focusable={false} keyboardScroll cols={[
          { label: "Person" }, { label: "Contact" }, { label: "Role & workspace" }, { label: "Rights" },
          { label: "Business & files" }, { label: "Activity & agreements" }, { label: "", width: 92 },
        ]}>
          {page === 1 && teamPins.rows.map(user => {
            const firm = workspace(user);
            const profile = firm ?? roleAccessProfile(user.role);
            const state = teamLogin(user);
            const open = () => setMemberId(user.id);
            const pinned = teamPins.isPinned(user.id);
            return <Tr key={"team:" + user.id} onClick={open} className={pinned ? "table-row-pinned" : undefined}>
              <Td><b>{user.name}</b> {user.id === adminId && <CellChip>You</CellChip>}
                <div><CellChip tone={state === "active" ? "ok" : state === "suspended" || state === "invite_failed" ? "bad" : "warn"}>{labelize(state)}</CellChip></div>
              </Td>
              <Td>{user.email}<div className="sub">{user.phone || "No phone on file"}</div></Td>
              <Td><b>{profile.label}</b><div className="sub">{profile.workspace}</div>
                {user.partner_seat && <div className="sub">{user.partner_seat === "owner" ? "Firm owner" : "Firm staff"}</div>}</Td>
              <Td><Rights values={user.account_types} suspended={state === "suspended"} /></Td>
              <Td>{user.referral_partner_company_name || "No linked profile"}
                {user.referral_partner_company_id && <div>{user.company_kind === "house" ? <CellChip>House</CellChip>
                  : user.company_agreement_signed ? <CellChip tone="ok">Signed</CellChip> : <CellChip tone="warn">Unsigned</CellChip>}</div>}</Td>
              <Td><span className="sub">Joined {user.created_at ? formatDate(user.created_at) : "unknown"}</span>
                <TeamDocuments user={user} partner={isReferralPartner(user.role) || !!firm} /></Td>
              {actions(user.name, pinned, () => teamPins.togglePin(user.id), open)}
            </Tr>;
          })}
          {clientPins.rows.map(row => {
            const id = clientAccessRowId(row);
            const open = () => setSubject({ subject_kind: row.subject_kind, subject_id: row.subject_id });
            const pinned = clientPins.isPinned(id);
            return <Tr key={id} onClick={open} className={pinned ? "table-row-pinned" : undefined}>
              <Td><b>{row.client_name}</b><div><CellChip tone={LOGIN_TONE[row.login_state]}>{accessLabel(row)}</CellChip></div></Td>
              <Td>{row.email || "No email"}<div className="sub">{row.phone || "No phone on file"}</div></Td>
              <Td><b>Client</b><div className="sub">{labelize(row.origin)}</div></Td>
              <Td><Rights values={row.account_types} suspended={row.account_status === "suspended"} /></Td>
              <Td><span title={row.businesses.join(", ")}>{row.businesses[0] || "—"}{row.businesses.length > 1 && " +" + (row.businesses.length - 1)}</span>
                <div className="sub">{row.file_count} {row.file_count === 1 ? "file" : "files"}</div></Td>
              <Td><span className="sub">Last active · {formatDate(row.last_active_at)}</span>
                {passcodeSummary(row) && <div className="sub" title={passcodeSummary(row, true) ?? undefined}>{passcodeSummary(row)}</div>}</Td>
              {actions(row.client_name, pinned, () => clientPins.togglePin(id), open)}
            </Tr>;
          })}
        </Table>
      </TableWorkspace>
      {pending && <div role="status" className="panel-b">Loading directory…</div>}
      {!pending && !failed && total === 0 && <div className="panel-b">No matching people. <Btn size="sm" onClick={clear}>Clear filters</Btn></div>}
    </Panel>
    {inviteOpen && <InviteMemberDialog open onClose={() => setInviteOpen(false)} />}
    {selected && <TeamMemberDrawer key={selected.id} user={selected} companies={companies} currentUserId={adminId} onClose={() => setMemberId(null)} />}
    {subject && <ClientAccessDrawer key={subject.subject_kind + ":" + subject.subject_id} row={subject} onClose={() => setSubject(null)} />}
  </>;
}
