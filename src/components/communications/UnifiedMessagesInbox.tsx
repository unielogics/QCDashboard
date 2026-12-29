"use client";

// The inbox, grouped by PERSON.
//
// One row per contact — whoever messaged most recently sits on top. Expanding
// a contact (accordion, one open at a time) shows every conversation they
// appear in across in-system chat, email, and SMS, so an operator can refresh
// their memory of the whole relationship without hunting through sources.
//
// AI-intake conversations are deliberately absent: the client's dialogue with
// the underwriter AI is a workflow with its own screen, and mixing machine
// traffic into this list buried the messages that need a human. The backend
// enforces the exclusion; this component never sees them.

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Icon } from "@/components/design-system/Icon";
import { Btn, BtnLink, CellChip, Input, PageHeader, Select, cx } from "@/components/ds";
import { PageActionMenu } from "@/components/ds/PageActionMenu";
import { useUI } from "@/store/ui";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { Role } from "@/lib/enums.generated";
import { conciergeInbox, conciergePath, validIntake } from "@/lib/concierge";
import { ConciergeInbox } from "./ConciergeInbox";
import { LeadResponseCenter } from "./LeadResponseCenter";
import { useResponseAccess } from "./LeadResponseContext";
import { responseInbox, responseTarget } from "@/lib/leadResponseLinks";
import { LIVE_MESSAGE_QUERY_OPTIONS, type UnifiedCommunicationThread, type UnifiedContactPage } from "@/lib/communications";
import { NewMessageDrawer } from "./NewMessageDrawer";
import { UnifiedThreadConversation } from "./UnifiedThreadConversation";

const CHANNEL_OPTIONS = [
  ["", "All channels"],
  ["client", "In-system chat"],
  ["desk", "Dealer desk"],
  ["email", "Email"],
  ["sms", "SMS"],
] as const;

/** Operator-facing channel names — "client"/"desk" are both in-system chat. */
function channelLabel(channel: string) {
  return ({ client: "chat", desk: "desk", email: "email", sms: "sms" } as Record<string, string>)[channel] ?? channel;
}

function channelTone(channel: string): "acc" | "gold" | "mut" | "pet" {
  return ({ client: "acc", desk: "gold", email: "mut", sms: "pet" } as const)[channel as "client" | "desk" | "email" | "sms"] ?? "mut";
}

function sourceLabel(thread: UnifiedCommunicationThread) {
  return ({ servicing: "Loan support", loan: "Funding", dealer: "Audit", rep: "Rep", email: "Mailbox", sms: "SMS" } as Record<string, string>)[thread.source_kind] ?? thread.source_kind;
}

function when(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function UnifiedMessagesInbox() {
  const route = useSearchParams();
  const { data: me, authScope } = useCurrentUser();
  const desk = me?.role === Role.SUPER_ADMIN || me?.role === Role.LOAN_EXEC;
  const { duty, loading, retry } = useResponseAccess();
  if (route.getAll("view").includes("response")) {
    const intakeId = route.get("intake_id");
    if (loading) return <p role="status">Checking duty access…</p>;
    if (!desk || !me || !duty || duty.actorId !== me.id || authScope !== duty.authScope || !responseTarget(route)) {
      return <div className="empty">Lead response unavailable. {retry && !duty && <Btn onClick={retry}>Retry</Btn>}
        <BtnLink href="/messages">All messages</BtnLink></div>;
    }
    return <LeadResponseCenter key={`${authScope}:${me.id}:${me.role}:${intakeId}`} actorId={me.id}
      admin={me.role === Role.SUPER_ADMIN} authScope={authScope} intakeId={intakeId} />;
  }
  // Keep normal contacts and conversation bodies out of this view entirely.
  if (route.get("view") === "concierge") {
    const intakeId = route.get("intake_id");
    if (!desk || !me || !authScope || route.getAll("intake_id").length > 1 || (intakeId !== null && !validIntake(intakeId))) {
      return <div className="empty">Application concierge unavailable. <BtnLink href="/messages">All messages</BtnLink></div>;
    }
    return <ConciergeInbox key={`${authScope}:${me.id}:${me.role}:${intakeId}`} authScope={authScope} actorId={me.id} intakeId={intakeId} />;
  }
  return <ContactInbox showConcierge={desk} />;
}

function ConciergeAlert() {
  const api = useAuthedApi();
  const { data: me, authScope } = useCurrentUser();
  const { duty, loading } = useResponseAccess();
  const alerts = useQuery({
    queryKey: ["concierge-deadlines", authScope, me?.id, me?.role],
    enabled: Boolean(me?.id && authScope && !duty && !loading),
    queryFn: ({ signal }) => api<{waiting: number; overdue: number}>(conciergePath + "/alerts", { signal }),
    refetchInterval: 15_000, retry: false, gcTime: 0, refetchOnWindowFocus: "always",
  });
  const counts = alerts.isError || alerts.isPaused || duty || loading ? null : alerts.data;
  return <>
    {duty && <BtnLink href={responseInbox} size="sm" variant="pri">Lead Response Center</BtnLink>}
    <BtnLink href={conciergeInbox} size="sm"><Icon name="spark" size={14} /> Application concierge</BtnLink>
    {counts && counts.waiting > 0 && <span role="status">
      <CellChip tone={counts.overdue ? "bad" : "warn"}>{counts.waiting} awaiting follow-up · {counts.overdue} overdue</CellChip>
    </span>}
  </>;
}

function ContactInbox({ showConcierge }: { showConcierge: boolean }) {
  const openElaraTasks = useUI((state) => state.openElaraTasks);
  const apiCall = useAuthedApi();
  const route = useSearchParams();
  const router = useRouter();
  const requestedThread = route.get("thread")?.trim() || null;
  const requestedChannel = CHANNEL_OPTIONS.some(([value]) => value === route.get("channel")) ? route.get("channel") || "" : "";
  const [search, setSearch] = useState("");
  const [channel, setChannel] = useState("");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [composeOpen, setComposeOpen] = useState(false);
  /**
   * Phone layout only: which of the two screens is showing. Derived from the
   * same activeThreadId the desktop pane uses — a second source of truth for
   * "what is open" would drift the moment either one changed.
   */
  const [mobileView, setMobileView] = useState<"list" | "thread">("list");

  const query = useMemo(() => {
    const params = new URLSearchParams({ limit: "120" });
    if (search.trim()) params.set("q", search.trim());
    if (channel) params.set("channel", channel);
    if (unreadOnly) params.set("unread_only", "true");
    return params.toString();
  }, [search, channel, unreadOnly]);

  const contacts = useQuery({
    queryKey: ["unified-communication-contacts", query],
    queryFn: () => apiCall<UnifiedContactPage>(`/communications/contacts?${query}`),
    ...LIVE_MESSAGE_QUERY_OPTIONS,
  });

  // A notification identifies one exact conversation, even when it is outside
  // the current contact/filter window. Never substitute another person's thread.
  useEffect(() => {
    setActiveThreadId(requestedThread);
    setOpenKey(contacts.data?.items.find((contact) => contact.threads.some((thread) => thread.id === requestedThread))?.key ?? null);
    setChannel(requestedChannel);
    setMobileView(requestedThread ? "thread" : "list");
    // Contact refreshes must not replace the requested conversation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestedThread, requestedChannel]);

  const selectThread = (threadId: string) => {
    setActiveThreadId(threadId); setMobileView("thread");
    const params = new URLSearchParams(route.toString()); params.set("thread", threadId);
    router.replace(`/messages?${params}`, { scroll: false });
  };

  const toggle = (key: string, latestThreadId: string) => {
    const contact = contacts.data?.items.find((c) => c.key === key);
    // One conversation: nothing to expand, so open it. Several: expand the
    // picker and let them choose rather than guessing which they meant.
    if ((contact?.threads.length ?? 0) <= 1) {
      setOpenKey(key);
      selectThread(latestThreadId);
      return;
    }
    if (openKey === key) { setOpenKey(null); return; }
    setOpenKey(key);
  };

  return (
    <div className={cx("global-messages-page", `m-${mobileView}`)}>
      <PageHeader
        title="Messages"
        lede="Every person you talk to — in-system chat, email, and SMS — grouped by contact, newest first."
        actions={<div className="row"><Btn variant="pri" onClick={() => setComposeOpen(true)}><Icon name="plus" size={14} /> New message</Btn><PageActionMenu label="Message actions" items={[{ label: "Open Elara tasks", onSelect: openElaraTasks }, { label: "Open files", href: "/admin/ai-underwriter-leads" }, { label: "Open dealer messages", href: "/admin/dealer-messages" }]} /></div>}
        meta={<><CellChip tone="acc">{contacts.data?.total ?? 0} contacts</CellChip><CellChip tone={(contacts.data?.unread_total ?? 0) ? "warn" : "mut"}>{contacts.data?.unread_total ?? 0} unread</CellChip>
          {showConcierge && <ConciergeAlert />}
        </>}
      />
      <div className="global-inbox">
        <aside className="global-inbox-rail">
          <div className="global-inbox-search"><span><Icon name="search" size={14} /></span><Input aria-label="Search contacts and messages" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search people, email, phone..." /></div>
          <div className="global-inbox-filters two">
            <Select aria-label="Filter by channel" value={channel} onChange={(event) => setChannel(event.target.value)}>{CHANNEL_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select>
            <Btn size="sm" variant={unreadOnly ? "pri" : undefined} onClick={() => setUnreadOnly((value) => !value)}>Unread</Btn>
          </div>
          <div className="global-inbox-list">
            {contacts.isLoading ? <div className="empty"><span className="spinner solo" />Loading contacts...</div> : null}
            {contacts.isError ? <div className="empty">The inbox could not be loaded.</div> : null}
            {contacts.data?.items.map((contact) => {
              const open = openKey === contact.key;
              return (
                <div key={contact.key} className={cx("contact-group", open && "open")}>
                  <button
                    type="button"
                    className={cx("global-thread-row", open && "on", contact.unread_total > 0 && "unread")}
                    aria-expanded={open}
                    onClick={() => toggle(contact.key, contact.latest_thread_id)}
                  >
                    <span className="global-thread-avatar">{contact.name.slice(0, 2).toUpperCase()}</span>
                    <span className="grow trunc">
                      <span className="global-thread-title"><b className="trunc">{contact.name}</b><time>{when(contact.latest_at)}</time></span>
                      <span className="global-thread-preview trunc">{contact.latest_snippet || "Conversation"}</span>
                      <span className="global-thread-badges">
                        {contact.channels.map((ch) => <CellChip key={ch} tone={channelTone(ch)}>{channelLabel(ch)}</CellChip>)}
                        {contact.threads.length > 1 ? <CellChip tone="mut">{contact.threads.length} conversations</CellChip> : null}
                        {contact.unread_total ? <CellChip tone="warn">{contact.unread_total} new</CellChip> : null}
                      </span>
                    </span>
                    {contact.threads.length > 1 ? (
                      <span className="contact-caret"><Icon name={open ? "chevU" : "chevD"} size={14} /></span>
                    ) : null}
                  </button>
                  {/* A single conversation needs no picker — the contact row
                      already selected it, and listing it again just repeats
                      the person's name back at them. */}
                  {open && contact.threads.length > 1 ? (
                    <div className="contact-threads" role="list">
                      {contact.threads.map((thread) => (
                        <button
                          key={thread.id}
                          type="button"
                          role="listitem"
                          className={cx("contact-thread-row", activeThreadId === thread.id && "on")}
                          onClick={() => selectThread(thread.id)}
                        >
                          <CellChip tone={channelTone(thread.channel)}>{sourceLabel(thread)}</CellChip>
                          <span className="grow trunc">
                            <span className="trunc"><b>{thread.title}</b>{thread.source_ref ? <span className="sub"> · {thread.source_ref}</span> : null}</span>
                            <span className="contact-thread-snippet trunc">{thread.latest_snippet || thread.source_label || channelLabel(thread.channel)}</span>
                          </span>
                          <time>{when(thread.latest_at)}</time>
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              );
            })}
            {!contacts.isLoading && !contacts.isError && !contacts.data?.items.length ? <div className="empty">No contacts match these filters.</div> : null}
          </div>
        </aside>
        <section className="global-inbox-thread">
          {/* Phone only: the way back to the list. */}
          <button type="button" className="thread-back" onClick={() => setMobileView("list")}>
            <Icon name="chevL" size={15} /> All messages
          </button>
          {activeThreadId ? <UnifiedThreadConversation key={activeThreadId} threadId={activeThreadId} /> : <div className="empty global-inbox-empty"><Icon name="chat" size={28} /><b>Select a contact</b><span>Expand a contact to see every conversation with them — chat, email, and SMS.</span></div>}
        </section>
      </div>
      <NewMessageDrawer
        open={composeOpen}
        onClose={() => setComposeOpen(false)}
        onSent={(threadId) => {
          if (threadId) {
            // Let the refreshed contact list resolve which contact owns it.
            selectThread(threadId);
            setOpenKey(null);
          }
        }}
      />
    </div>
  );
}
