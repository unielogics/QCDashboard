"use client";
import { ActionIcon } from "@/components/ds/ActionIcon";

// The first thing on the Banking sub-tab: ask the client to connect their bank
// through Plaid. The owner: "plaid needs to be the first option available to
// upload bank statements ... Even in evidence and banking I can't see where I
// can request PLAID connection to pull statements." Until now the only request
// control sat inside the banking panel under a neutral label, never named
// Plaid in the email, and vanished once banking was marked complete.
//
// The bar posts a bank_connect room reminder. An accepted upload can satisfy
// evidence requirements without setting up any ongoing bank connection.

import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Btn, Callout, CellChip, Sub } from "@/components/ds";
import { Icon } from "@/components/design-system/Icon";
import { useCurrentUser, useDevUser } from "@/hooks/useApi";
import { api } from "@/lib/api";
import { requiresBankUpdate } from "@/lib/plaidStatus";
import { isVisualQa, useConsoleAuth } from "@/lib/consoleAuth";
import { requestScopedRoomLink, type ScopedRoomRequest } from "@/lib/scopedRoomRequest";
import type { ApplicationBankState, FileOwnerRequirementState } from "@/lib/applicationProfile";

type RoomRequestResult = { room_url: string; overall_status: string; deliveries: { channel: string; status: string; detail?: string | null }[] };

/** What the bar says about statement PDFs for this file. */
export function statementsNote(banks: Pick<ApplicationBankState, "statements_enabled" | "statements_preferred" | "available_products"> | null | undefined): string | null {
  if (!banks) return null;
  if (banks.statements_enabled) return "Statement PDFs are on: Plaid delivers the bank's own monthly statements, read like an upload.";
  if (banks.statements_preferred && !banks.available_products.includes("statements")) {
    return "Statement PDFs are on for this file, but the Plaid account is not enabled for the Statements product yet. Until it is, a connection delivers the asset report (monthly balances, deposits and withdrawals) and statements come in by upload.";
  }
  return null;
}

/** The headline for the bar, from what the file already has. */
export function connectionHeadline(state: Pick<FileOwnerRequirementState, "bank_connection_count" | "business_banking_complete" | "bank_statement_months"> | null | undefined): string {
  const connections = state?.bank_connection_count ?? 0;
  if (connections > 0) return `${connections} bank connection${connections === 1 ? "" : "s"} on this file`;
  if (state?.business_banking_complete) {
    return state.bank_statement_months > 0 ? `Banking complete from ${state.bank_statement_months} accepted statement months` : "Banking complete";
  }
  return "No bank connected yet";
}

export function plaidRequestMode(banks: ApplicationBankState | null | undefined, complete: boolean) {
  if (banks?.enabled === false || banks?.enabled === true && !banks.selected_products?.length) return "disabled";
  const items = (banks?.items ?? []).filter(item => item.status !== "removed");
  if (banks?.connections_requiring_client_authorization || items.some(item =>
    requiresBankUpdate(item) ||
    item.authorization_state === "client_authorization_required" || item.pending_products?.length
  )) return "repair";
  if (items.length > 0) return "connected";
  return complete ? "optional" : "first";
}

export function PlaidRequestBarView({
  mode = "first",
  headline,
  note,
  sending,
  roomUrl,
  result,
  error,
  onSend,
  onCreateLink,
  onCopy,
}: {
  mode?: "first" | "optional" | "repair";
  headline: string;
  note: string | null;
  sending: boolean;
  roomUrl: string | null;
  result: string | null;
  error: string | null;
  onSend: () => void;
  onCreateLink: () => void;
  onCopy: () => void;
}) {
  return (
    <section className="plaid-request-bar" aria-label="Plaid bank connection">
      <div className="plaid-request-bar-main">
        <span className="plaid-request-bar-icon"><Icon name="building" size={18} /></span>
        <div className="grow">
          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <b>Plaid bank connection</b>
            <CellChip tone={mode === "repair" ? "warn" : "acc"}>{mode === "repair" ? "Needs attention" : mode === "optional" ? "Optional" : "First option"}</CellChip>
          </div>
          <Sub>{headline}. {mode === "optional"
            ? "The existing evidence counts. To set up automatic refresh, ask the client to authorize their business bank in the secure room."
            : mode === "repair"
              ? "Open the secure room on Banking so the client can review their permissions or reconnect their bank."
              : "Ask the client to connect their business bank through Plaid. Where available, the room offers a six-month statement upload as the fallback."}</Sub>
          {note ? <Sub>{note}</Sub> : null}
        </div>
        <div className="plaid-request-bar-actions">
          <Btn variant="pri" disabled={sending} onClick={onSend}><Icon name="send" size={14} />{sending ? "Sending…" : "Request Plaid connection"}</Btn>
          <ActionIcon icon={roomUrl ? "copy" : "link"} label={(roomUrl ? "Copy banking link" : "Create banking link")} disabled={sending} onClick={roomUrl ? onCopy : onCreateLink} />
        </div>
      </div>
      {result ? <Callout tone="ok" icon={<Icon name="check" size={16} />}>{result}</Callout> : null}
      {error ? <Callout tone="bad" icon={<Icon name="alert" size={16} />}>{error}</Callout> : null}
    </section>
  );
}

export function PlaidRequestBar({
  profileId,
  state,
  banks,
  onSent,
}: {
  profileId: string;
  state: FileOwnerRequirementState | null | undefined;
  banks: ApplicationBankState | null | undefined;
  onSent?: () => Promise<unknown> | void;
}) {
  const viewer = useCurrentUser(), devUser = useDevUser(), { getToken } = useConsoleAuth();
  const queryClient = useQueryClient();
  const authScope = viewer.authReady === true && viewer.data ? viewer.authScope ?? null : null;
  const scopeKey = JSON.stringify([authScope, viewer.data?.role ?? null, profileId]);
  const activeScope = useRef(scopeKey); activeScope.current = scopeKey;
  const lifetime = useRef<{ scopeKey: string; controller: AbortController } | null>(null);
  const current = () => activeScope.current === scopeKey && lifetime.current?.scopeKey === scopeKey && !lifetime.current.controller.signal.aborted && Boolean(authScope && profileId);
  const [feedback, setFeedback] = useState<{ scopeKey: string; roomUrl: string; result: string | null; error: string | null } | null>(null);
  useEffect(() => {
    const controller = new AbortController(); lifetime.current = { scopeKey, controller }; setFeedback(null);
    return () => { controller.abort(); if (lifetime.current?.controller === controller) lifetime.current = null; };
  }, [scopeKey]);
  const visible = authScope && feedback?.scopeKey === scopeKey ? feedback : null;
  const request = useMutation({
    mutationFn: (captured: ScopedRoomRequest) => requestScopedRoomLink<RoomRequestResult>(captured, { api, getToken, devUser, allowDevIdentity: isVisualQa, purpose: "bank_connect" }),
    retry: false,
    onSuccess: async (data, captured) => {
      if (captured.signal.aborted || !captured.current()) return;
      setFeedback({ scopeKey: captured.scopeKey, roomUrl: data.room_url,
        result: captured.channel === "none" ? "Banking link created. Nothing was sent; copy it into your own message." : data.overall_status === "success" ? "Plaid connection requested by email. The link opens the room on its banking tab." : null,
        error: captured.channel === "email" && data.overall_status !== "success" ? "The room link is ready, but the email did not go out. Copy the banking link and send it yourself." : null });
      try {
        await Promise.all([
          onSent?.(),
          queryClient.invalidateQueries({ queryKey: ["application-room-deliveries", profileId, authScope, viewer.data?.role ?? null] }),
        ]);
      }
      catch { if (!captured.signal.aborted && captured.current()) setFeedback(value => value?.scopeKey === captured.scopeKey ? { ...value, error: "The request was saved, but this view could not refresh. The room link remains available; refresh the file to check the latest state." } : value); }
    },
    onError: (reason, captured) => { if (!captured.signal.aborted && captured.current()) setFeedback({ scopeKey: captured.scopeKey, roomUrl: "", result: null, error: reason instanceof Error ? reason.message : "The Plaid request could not be sent." }); },
  });
  const pending = request.isPending && request.variables?.scopeKey === scopeKey && !request.variables.signal.aborted;
  const start = (channel: "email" | "none") => { if (current() && !pending) request.mutate({ scopeKey, profileId, channel, signal: lifetime.current!.controller.signal, current }); };
  const mode = plaidRequestMode(banks, !!state?.business_banking_complete);
  if (mode === "disabled") return <Callout tone="warn">Plaid is unavailable for this file. Check the selected products and connection settings before requesting bank access.</Callout>;
  if (mode === "connected") return null;
  return (
    <PlaidRequestBarView
      mode={mode}
      headline={connectionHeadline(state)}
      note={statementsNote(banks)}
      sending={!authScope || pending}
      roomUrl={visible?.roomUrl ?? null}
      result={visible?.result ?? null}
      error={visible?.error ?? null}
      onSend={() => start("email")}
      onCreateLink={() => start("none")}
      onCopy={async () => {
        if (!current() || !visible?.roomUrl) return;
        try {
          await navigator.clipboard.writeText(visible.roomUrl);
          if (current()) setFeedback(value => value === visible ? { ...value, result: "Banking link copied." } : value);
        } catch {
          if (current()) setFeedback(value => value === visible ? { ...value, error: "Copy failed. Allow clipboard access and try again." } : value);
        }
      }}
    />
  );
}
