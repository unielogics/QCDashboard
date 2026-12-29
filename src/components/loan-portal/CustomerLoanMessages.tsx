"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Btn, Callout, Loading } from "@/components/ds";
import { useAuthedApi } from "@/hooks/useApi";
import { loanLabel, loanOption, loanPath, portalError, type PortalLoan } from "@/lib/loanPortal";
import style from "./messages.module.css";

type Thread = PortalLoan & { unread_count: number };
type Message = { id: string; body: string; mine: boolean; sent_at: string; seen: boolean };

export function CustomerLoanMessages({ userId, funding, children }: {
  userId: string; funding: boolean; children: ReactNode;
}) {
  const api = useAuthedApi();
  const [selected, setSelected] = useState<string | null>(null);
  useEffect(() => {
    const read = () => setSelected(new URLSearchParams(window.location.search).get("loan") || "");
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);
  const threads = useQuery({
    queryKey: ["loan-threads", userId],
    queryFn: ({signal}) => api<{items: Thread[]}>("/loan-portal/messages", {signal}),
    retry: false, gcTime: 0, refetchInterval: 30000,
  });
  const items = threads.data?.items || [];
  const active = selected ? items.find(t => t.id === selected) : funding ? undefined : items[0];
  const count = items.reduce((total, item) => total + item.unread_count, 0);
  function select(id: string) {
    window.history.replaceState(null, "", id ? "/messages?loan=" + encodeURIComponent(id) : "/messages");
    setSelected(id);
  }
  return <div className={style.inbox}>
    <nav className={style.nav} aria-label="Message inbox">
      {funding && <Btn variant={!selected ? "pri" : undefined} onClick={() => select("")}>Applications</Btn>}
      <label>Loan support{count ? " (" + count + " new)" : ""}
        <select aria-label="Loan support" value={active?.id || ""} onChange={e => select(e.target.value)}>
          {!active && <option value="" disabled>Choose a loan</option>}
          {items.map(t => <option key={t.id} value={t.id}>
            {loanOption(t)}{t.unread_count ? " · " + t.unread_count + " new" : ""}
          </option>)}
        </select>
      </label>
      <Link href="/loan-portal">Back to loans</Link>
    </nav>
    {selected === null ? <Loading>Loading messages…</Loading> :
      funding && !selected ? children : threads.isLoading ? <Loading>Loading support…</Loading> :
      threads.error ? <Callout tone="bad">Unable to load loan support. <Btn onClick={() => void threads.refetch()}>Retry</Btn></Callout> :
      active ? <Conversation key={active.id} userId={userId} loan={active} /> :
      <Callout>This loan is unavailable. Choose another loan to contact support.</Callout>}
  </div>;
}

function Conversation({userId, loan}: {userId: string; loan: Thread}) {
  const api = useAuthedApi();
  const cache = useQueryClient();
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const path = loanPath(loan.id) + "/messages";
  const key = ["loan-messages", userId, loan.id];
  const messages = useQuery({
    queryKey: key, queryFn: ({signal}) => api<{items: Message[]}>(path, {signal}),
    gcTime: 0, retry: false, refetchInterval: 15000,
  });
  const rows = messages.data?.items;
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [rows?.length]);
  useEffect(() => {
    if (!rows || messages.error) return;
    async function acknowledge() {
      const ids = rows?.filter(m => !m.mine && !m.seen).map(m => m.id) || [];
      if (document.visibilityState !== "visible" || !ids.length) return;
      for (let i=0; i<ids.length; i+=500) {
        await api(path + "/seen", {method:"POST", body:JSON.stringify({message_ids:ids.slice(i,i+500)})});
      }
      await cache.invalidateQueries({queryKey: ["loan-threads",userId]});
    }
    const onVisible = () => { void acknowledge().catch(() => undefined); };
    onVisible();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [api, cache, rows, messages.error, messages.dataUpdatedAt, path, userId]);
  async function send() {
    if (sending || !body.trim()) return;
    setSending(true);
    setError("");
    try {
      await cache.cancelQueries({queryKey:key});
      const result = await api<{items:Message[]}>(path, {method:"POST", body:JSON.stringify({body:body.trim()}), retryDelaysMs:[]});
      cache.setQueryData(key,result);
      setBody("");
    } catch (e) {
      setError(portalError(e,"Could not confirm delivery. Check the conversation before sending again."));
      void messages.refetch();
    } finally {
      setSending(false);
    }
  }
  return <section className={style.thread}>
    <header><h2>Loan support</h2><p>{loanLabel(loan)}</p></header>
    <div ref={list} role="log" aria-label="Conversation with loan support" className={style.log}>
      {messages.isLoading ? <Loading>Loading messages…</Loading> :
        messages.error ? <Callout tone="bad">Messages unavailable. <Btn onClick={() => void messages.refetch()}>Retry</Btn></Callout> :
        rows?.length ? rows.map(m => <article key={m.id} data-mine={m.mine}>
          <strong>{m.mine ? "You" : "Loan support"}</strong>
          <p>{m.body}</p><small>{new Date(m.sent_at).toLocaleString()}{m.mine && m.seen ? " · Seen" : ""}</small>
        </article>) : <p>Send your question here. A member of the loan team will reply in this conversation.</p>}
    </div>
    <form onSubmit={e => { e.preventDefault(); void send(); }}>
      <label htmlFor="loan-question">Message the loan team</label>
      <textarea id="loan-question" maxLength={8000} rows={3} value={body} disabled={sending}
        onChange={e => setBody(e.target.value)} placeholder="How can we help with this loan?" />
      {error && <div role="alert">{error}</div>}
      <footer><small>Leave out account numbers and passwords.</small>
        <Btn variant="pri" disabled={!body.trim() || sending || !!messages.error} onClick={() => void send()}>
          {sending ? "Sending…" : "Send message"}
        </Btn>
      </footer>
    </form>
  </section>;
}
