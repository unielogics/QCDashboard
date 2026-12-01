"use client";

import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Btn, Callout, Field, Input, Select, Textarea } from "@/components/ds";
import { Drawer } from "@/components/ds/Drawer";
import { ApiError } from "@/lib/api";
import { useAuthedApi } from "@/hooks/useApi";
import type { OfferDelivery, OfferDeliveryItem } from "@/lib/offerDeliveryState";

/** The exact saved version a desk decision answers. */
export type DeskDecisionTerms = {
  kind: "application_term_sheet" | "production_term_sheet";
  id: string; version: number; label: string; description?: string | null;
};
export type DeskDecisionResponse = "accepted" | "declined";
type Basis = "desk_approval" | "client_outside_system" | "relayed_by_partner" | "signed_paperwork";

/** Why a decision can be on file although nothing was delivered. The first is the desk's own call and
 *  can only approve: a decline always comes from the client or someone speaking for them. */
export const DESK_DECISION_BASES: Array<{ value: Basis; label: string; approvalOnly?: boolean }> = [
  { value: "desk_approval", label: "Desk approval, the client is not being asked", approvalOnly: true },
  { value: "client_outside_system", label: "The client told us outside this system" },
  { value: "relayed_by_partner", label: "A partner or representative relayed it" },
  { value: "signed_paperwork", label: "Signed paperwork is on file" },
];

/** Decide on the saved terms version without delivering it: nothing is emailed, nothing reaches the
 *  client's room. The version is frozen with the decision and Closing opens from it. */
export function DeskDecisionDrawer({ open, onClose, profileId, terms, mode = "both", initialResponse = "accepted", workingChanges = false, onRecorded }: {
  open: boolean; onClose: () => void; profileId: string; terms: DeskDecisionTerms | null;
  mode?: "client" | "internal" | "both";
  initialResponse?: DeskDecisionResponse;
  /** The working loan differs from the saved version this decision answers. */
  workingChanges?: boolean;
  onRecorded?: (result: { delivery: OfferDelivery; item: OfferDeliveryItem }) => Promise<unknown> | void;
}) {
  const api = useAuthedApi();
  const queryClient = useQueryClient();
  const [response, setResponse] = useState<DeskDecisionResponse>(initialResponse);
  const [basis, setBasis] = useState<Basis | "">("");
  const [contact, setContact] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // With unsaved working changes the decision still answers the saved version: say so before it counts.
  const [savedConfirmed, setSavedConfirmed] = useState(false);
  // Retrying the same decision reuses its key; an edited decision gets a new one.
  const attempt = useRef<{ body: string; key: string } | null>(null);
  useEffect(() => {
    if (!open) return;
    attempt.current = null;
    setResponse(initialResponse); setBasis(mode === "client" ? "" : initialResponse === "declined" ? "client_outside_system" : "desk_approval");
    setContact(""); setNote(""); setError(""); setBusy(false); setSavedConfirmed(false);
  }, [open, mode, initialResponse, terms?.id, terms?.version]);
  const blocked = !basis || (workingChanges && !savedConfirmed);
  const bases = DESK_DECISION_BASES.filter(option => mode === "internal" ? option.value === "desk_approval"
    : !option.approvalOnly || (mode !== "client" && response === "accepted"));
  const title = mode === "client" ? "Record client decision" : "Decide without sending";
  const submitLabel = mode === "client" ? (response === "accepted" ? "Record approval" : "Record denial")
    : response === "accepted" ? "Approve these terms" : "Record the decline";

  function changeResponse(next: DeskDecisionResponse) {
    setResponse(next);
    if (next === "declined" && basis === "desk_approval") setBasis("client_outside_system");
  }

  async function record() {
    if (!terms || busy || blocked) return;
    setBusy(true); setError("");
    try {
      const payload = {
        item: { kind: terms.kind, term_sheet_id: terms.id, expected_version: terms.version },
        response, basis, note: note.trim() || null,
        ...(basis !== "desk_approval" && contact.trim() ? { decision_contact_name: contact.trim() } : {}),
      };
      const body = JSON.stringify(payload);
      if (!attempt.current || attempt.current.body !== body) attempt.current = { body, key: crypto.randomUUID() };
      const result = await api<{ delivery: OfferDelivery; item: OfferDeliveryItem }>(`/application-profiles/${profileId}/offer-deliveries/desk-decision`, {
        method: "POST",
        body: JSON.stringify({ ...payload, idempotency_key: attempt.current.key }),
      });
      await Promise.allSettled(["coverage-closing", "application-underwriting", "closing-stipulations", "application-profile", "application-client-terms"].map(name => queryClient.invalidateQueries({ queryKey: [name, profileId] })));
      try { await onRecorded?.(result); } catch { /* the decision is saved; the caller's refresh can be repeated */ }
      onClose();
    } catch (reason) {
      const detail = reason instanceof ApiError ? (reason.body as { detail?: unknown } | undefined)?.detail : null;
      setError(typeof detail === "string" ? detail : reason instanceof Error ? reason.message : "The decision could not be recorded.");
    } finally {
      setBusy(false);
    }
  }

  return <Drawer open={open && Boolean(terms)} onClose={() => { if (!busy) onClose(); }} closeOnBackdrop={!busy} width="md"
    title={title} sub={terms ? `${terms.label} · saved version ${terms.version}` : undefined}
    footer={<><Btn onClick={onClose} disabled={busy}>Cancel</Btn><span className="sp" /><Btn variant="pri" onClick={() => void record()} disabled={busy || !terms || blocked}> {busy ? "Recording…" : submitLabel}</Btn></>}>
    {terms ? <div className="grid g12 desk-decision">
      <Callout tone="acc">{mode === "client" ? <>Record the decision the client communicated about this saved version. {response === "accepted" ? "Approval opens scheduling in Closing." : "Declining leaves this version closed to funding."}</> : mode === "internal" ? <><b>Internal desk approval.</b> This saves the desk’s approval under your name and opens Closing.</> : <>Record the decision on this exact saved version. An approval opens Closing.</>}</Callout>
      {terms.description ? <p className="sub desk-decision-terms">{terms.description}</p> : null}
      {workingChanges ? <Callout tone="warn">Your working loan has changes that are not in saved version {terms.version}. This decision answers the saved version. Save a new version first to decide on the changes.
        <label className="offer-delivery-attestation desk-decision-confirm"><input type="checkbox" checked={savedConfirmed} onChange={event => setSavedConfirmed(event.target.checked)} /><span>Decide on saved version {terms.version} as it stands</span></label></Callout> : null}
      {error ? <Callout tone="bad"><span role="alert">{error}</span></Callout> : null}
      {mode !== "internal" && <Field label="Decision"><Select aria-label="Decision" value={response} onChange={event => changeResponse(event.target.value as DeskDecisionResponse)}><option value="accepted">{mode === "client" ? "Client approved" : "Approve these terms"}</option><option value="declined">{mode === "client" ? "Client declined" : "Record a decline"}</option></Select></Field>}
      {mode !== "internal" && <Field label="On what basis" hint="Saved in the file history with your name."><Select aria-label="On what basis" value={basis} onChange={event => setBasis(event.target.value as Basis)}>
        {mode === "client" && <option value="" disabled>Select the source of the decision</option>}
        {bases.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </Select></Field>}
      {mode !== "internal" && basis !== "desk_approval" && <Field label="Client or representative name" hint="Optional. Enter the person who gave or relayed this decision.">
        <Input aria-label="Client or representative name" maxLength={180} value={contact} onChange={event => setContact(event.target.value)} />
      </Field>}
      <Field label="Note (optional)"><Textarea aria-label="Note (optional)" rows={3} maxLength={2000} value={note} onChange={event => setNote(event.target.value)} placeholder="Anything the file should remember about this decision" /></Field>
    </div> : null}
  </Drawer>;
}
