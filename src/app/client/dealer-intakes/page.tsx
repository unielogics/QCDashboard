"use client";

import { ActionIcon } from "@/components/ds/ActionIcon";


import type { CSSProperties } from "react";
import { uploadFile } from "@/lib/fileUpload";
import { V, type CssVars } from "@/components/design-system/cssVars";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@clerk/nextjs";
import { useRouter, useSearchParams } from "next/navigation";
import { apiBase } from "@/lib/api";
import { safeRoomTabUrl } from "@/lib/appUrl";
import { clientQueuedUploadCanSubmit, clientRequestedDocumentNeedsAction, isStaleRequestedDocumentError } from "@/lib/clientRoomDocuments";
import { isPasswordProtectedPdfUploadError, passwordProtectedPdfUploadNotice } from "@/lib/documentUpload";
import { PfsFormModal, DebtScheduleFormModal, type PfsFormPayload, type DebtScheduleFormPayload } from "@/components/intake/DraftFinancialFormModal";
import { chatActionStatusText, resolveChatActionTarget } from "@/components/intake/chatActionTargets";
import { CapitalReadinessSnapshotView } from "@/components/application/CapitalReadinessPanel";
import type { ApplicationCapitalReadinessSnapshot } from "@/lib/capitalReadiness";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { IntakeRoomPinGate } from "@/components/room/RoomPinFields";
import { SecureSsnPanel } from "@/components/room/SecureSsnPanel";

type Intake = {
  id: string;
  status: string;
  full_name: string;
  email: string;
  business_name?: string | null;
  loan_purpose?: string | null;
  result_snapshot?: Record<string, unknown> | null;
  updated_at: string;
  preferred_language?: "en" | "es";
  communication_locale?: "en" | "es" | null;
};

type RequestedDoc = { id: string; name: string; category?: string | null; required: boolean; status: string; request_kind?: string | null; source_file_id?: string | null; replacement_review_state?: string | null };
type UploadedFile = { id: string; requested_document_id?: string | null; file_name: string; size_bytes: number; status: string; created_at: string; is_password_protected?: boolean | null; analysis_status?: string | null; analysis_reason_code?: string | null; analysis_classification?: string | null; analysis_review_state?: string | null };
type ChatMessage = { id: string; role: "assistant" | "user"; content: string; created_at?: string };
type ChatAction = {
  id: string;
  source_message_id: string;
  requirement_key: string;
  action_type: "upload_own" | "complete_now" | "download_template" | "email_template" | "open_worksheet";
  template_kind?: string | null;
  label: string;
  status: string;
};
type ChatActionResult = { action_id: string; status: "executed" | "failed"; detail: string; download_url?: string | null; room_url?: string | null; form_url?: string | null; access_code?: string | null; delivery?: { recipient_masked?: string; provider_accepted?: boolean; status?: string } | null };
type IntakeDetail = { upload_url?: string | null; room_pin_setup_required?: boolean; intake: Intake; requested_documents: RequestedDoc[]; files: UploadedFile[]; assistant_message: string; messages: ChatMessage[]; chat_actions: ChatAction[]; ai_summary?: Record<string, unknown> | null; capital_readiness?: ApplicationCapitalReadinessSnapshot | null; communication_locale?: "en" | "es" | null };
type QueuedFile = { id: string; file: File; requestedDocumentId: string; status: "ready" | "uploading" | "uploaded" | "error"; message?: string; requiresRetarget?: boolean };

export default function ClientDealerIntakesPage() {
  const { data: currentUser } = useCurrentUser();
  return <ClientApplications key={currentUser?.id} locale={currentUser?.ui_locale} />;
}

function ClientApplications({ locale }: { locale?: "en" | "es" }) {
  const router = useRouter();
  const { getToken } = useAuth();
  const authed = useAuthedApi();
  const searchParams = useSearchParams();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [rows, setRows] = useState<Intake[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const activeIntake = useRef("");
  const intakeRead = useRef(0);
  const [detail, setDetail] = useState<IntakeDetail | null>(null);
  const [queuedFiles, setQueuedFiles] = useState<QueuedFile[]>([]);
  const [chatText, setChatText] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("Loading applications...");
  const [draftingDocKind, setDraftingDocKind] = useState<"pfs" | "debt_schedule" | null>(null);
  const [draftBusy, setDraftBusy] = useState(false);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState("");

  const openIntake = useCallback(async (id: string) => {
    const requestId = ++intakeRead.current;
    if (activeIntake.current !== id) {
      setQueuedFiles([]);
      setChatText("");
      setDraftingDocKind(null);
      setNotice("Loading application...");
    }
    setSelectedId(id); activeIntake.current = id;
    setDetail((current) => current?.intake.id === id ? current : null);
    const data = await authed<IntakeDetail>(`/buckets/client/intakes/${id}`);
    if (activeIntake.current !== id || requestId !== intakeRead.current) return;
    setNotice("");
    setDetail(data);
    setMessages(data.messages?.length ? data.messages : [{ id: `welcome-${id}`, role: "assistant", content: data.assistant_message }]);
  }, [authed]);

  const requestedId = searchParams?.get("intake");
  useEffect(() => {
    let current = true;
    intakeRead.current++;
    if (requestedId && requestedId !== activeIntake.current) {
      setDetail(null);
      setNotice("Loading application...");
    }
    authed<Intake[]>("/buckets/client/intakes").then(async (data) => {
      if (!current) return;
      setRows(data);
      const first = requestedId ? data.find((row) => row.id === requestedId) : data[0];
      if (!first) {
        setDetail(null);
        setSelectedId("");
        activeIntake.current = "";
        setNotice(requestedId ? "That application is unavailable on this account. Check your sign-in or contact your QC team." : "No applications are linked to this account yet.");
        return;
      }
      await openIntake(first.id);
    }).catch((error) => { if (current) setNotice(errorMessage(error)); });
    return () => { current = false; };
  }, [authed, openIntake, requestedId]);

  async function uploadQueued() {
    if (!detail) return;
    setBusy(true);
    setNotice("Uploading files...");
    const uploadedIds = new Set<string>();
    const lockedIds = new Set<string>();
    const lockedFiles: File[] = [];
    let staleCount = 0;
    try {
      for (const item of queuedFiles.filter(clientQueuedUploadCanSubmit)) {
        setQueuedFiles((current) => current.map((file) => (file.id === item.id ? { ...file, status: "uploading", message: "Preparing upload" } : file)));
        try {
          await uploadFile(
            { initPath: `/buckets/client/intakes/${detail.intake.id}/files/upload-init`, completePath: `/buckets/client/intakes/${detail.intake.id}/files/complete`, call: authed },
            item.file,
            { requestedDocumentId: item.requestedDocumentId || null, storageRejectedMessage: (file) => `Secure storage rejected ${file.name}.` },
          );
          uploadedIds.add(item.id);
          setQueuedFiles((current) => current.map((file) => (file.id === item.id ? { ...file, status: "uploaded", message: "Uploaded" } : file)));
        } catch (error) {
          if (isPasswordProtectedPdfUploadError(error)) {
            lockedIds.add(item.id);
            lockedFiles.push(item.file);
            setQueuedFiles((current) => current.filter((file) => file.id !== item.id));
          } else if (isStaleRequestedDocumentError(error)) {
            staleCount += 1;
            setQueuedFiles((current) => current.map((file) => (file.id === item.id ? {
              ...file,
              status: "error",
              requestedDocumentId: "",
              requiresRetarget: true,
              message: "The request changed. Choose a current document before retrying.",
            } : file)));
          } else {
            setQueuedFiles((current) => current.map((file) => (file.id === item.id ? { ...file, status: "error", message: errorMessage(error) } : file)));
          }
        }
      }
      await openIntake(detail.intake.id);
      setQueuedFiles((current) => current.filter((file) => !uploadedIds.has(file.id) && !lockedIds.has(file.id)));
      setNotice([
        staleCount ? "The document checklist changed while you were uploading. We refreshed it; choose the current request for the affected file and try again." : "",
        lockedFiles.length ? passwordProtectedPdfUploadNotice(lockedFiles) : "",
      ].filter(Boolean).join(" "));
    } finally {
      setBusy(false);
    }
  }

  async function sendChat() {
    if (!detail || !chatText.trim()) return;
    const text = chatText.trim();
    setMessages((current) => [...current, { id: `pending-${Date.now()}`, role: "user", content: text }]);
    setChatText("");
    setBusy(true);
    try {
      const data = await authed<IntakeDetail>(`/buckets/client/intakes/${detail.intake.id}/chat`, {
        method: "POST",
        body: JSON.stringify({ message: text }),
      });
      setDetail(data);
      setMessages(data.messages?.length ? data.messages : (current) => [...current, { id: `reply-${Date.now()}`, role: "assistant", content: data.assistant_message }]);
    } catch (error) {
      setNotice(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function executeChatAction(action: ChatAction) {
    if (!detail) return;
    setActionBusy(action.id);
    setNotice("");
    try {
      const result = await authed<ChatActionResult>(`/buckets/client/intakes/${detail.intake.id}/chat-actions/${action.id}`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      // PFS and debt schedule draft inline here; the P&L + balance sheet
      // worksheet and "Open the worksheet" open their minted link in a new tab.
      const target = resolveChatActionTarget(action, result, { inlineKinds: ["pfs", "debt_schedule"] });
      if (target.kind === "inline") {
        setDraftError(null);
        setDraftingDocKind(target.docKind);
      } else if (target.kind === "open") {
        window.open(target.url, "_blank", "noopener");
      } else if (action.action_type === "upload_own") {
        fileInputRef.current?.click();
      } else if (action.action_type === "download_template" && result.download_url) {
        const token = await getToken();
        const response = await fetch(`${apiBase}${result.download_url}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!response.ok) throw new Error("The approved template could not be downloaded.");
        const blob = await response.blob();
        const disposition = response.headers.get("content-disposition") || "";
        const filename = disposition.match(/filename="?([^";]+)"?/i)?.[1] || "financial-template";
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = filename;
        anchor.click();
        URL.revokeObjectURL(url);
      }
      // This portal renders in English (see lib/intakeCopy.ts header), so the
      // PIN sentence stays English here too.
      setNotice(chatActionStatusText(result));
      const refreshed = await authed<IntakeDetail>(`/buckets/client/intakes/${detail.intake.id}`);
      setDetail(refreshed);
      setMessages(refreshed.messages?.length ? refreshed.messages : messages);
    } catch (error) {
      setNotice(errorMessage(error));
    } finally {
      setActionBusy("");
    }
  }

  async function submitPfsForm(payload: PfsFormPayload) {
    if (!detail) return;
    setDraftBusy(true);
    setDraftError(null);
    try {
      await authed(`/buckets/client/intakes/${detail.intake.id}/requested-documents/pfs`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setDraftingDocKind(null);
      await openIntake(detail.intake.id);
    } catch (error) {
      setDraftError(errorMessage(error));
    } finally {
      setDraftBusy(false);
    }
  }

  async function submitDebtScheduleForm(payload: DebtScheduleFormPayload) {
    if (!detail) return;
    setDraftBusy(true);
    setDraftError(null);
    try {
      await authed(`/buckets/client/intakes/${detail.intake.id}/requested-documents/debt-schedule`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setDraftingDocKind(null);
      await openIntake(detail.intake.id);
    } catch (error) {
      setDraftError(errorMessage(error));
    } finally {
      setDraftBusy(false);
    }
  }

  function addFiles(files: FileList | null) {
    if (!files || !detail) return;
    const defaultDocId = missingDocs(detail)[0]?.id || detail.requested_documents[0]?.id || "";
    setQueuedFiles((current) => [
      ...current,
      ...Array.from(files).map((file) => ({
        id: `${file.name}-${file.size}-${file.lastModified}-${Math.random().toString(36).slice(2)}`,
        file,
        requestedDocumentId: defaultDocId,
        status: "ready" as const,
      })),
    ]);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  const bankingUrl = detail && safeRoomTabUrl(detail.upload_url, window.location.origin, "banking");
  const spanish = (detail?.communication_locale ?? detail?.intake.communication_locale ?? detail?.intake.preferred_language ?? locale) === "es";
  return (
    <main style={page()}>
      <header style={header}>
        <div>
          <div style={eyebrow()}>{spanish ? "Mis solicitudes" : "My applications"}</div>
          <h1 style={title}>{spanish ? "Preparación de capital" : "Capital Readiness"}</h1>
          <p style={muted()}>{spanish ? "Seleccione una solicitud para revisar sus datos, conectar su banco o añadir documentos." : "Choose an application to review your numbers, connect your bank or add documents."}</p>
        </div>
      </header>
      <div style={grid}>
        <aside style={panel()}>
          <h2 style={sectionTitle}>{spanish ? "Solicitudes" : "Applications"}</h2>
          <div style={{ display: "grid", gap: 8, marginTop: 12 }}>
            {rows.map((row) => (
              <button key={row.id} disabled={busy || Boolean(actionBusy) || draftBusy} style={selectedId === row.id ? activeRow() : rowButton()}
                aria-current={selectedId === row.id ? "true" : undefined}
                onClick={() => row.id === requestedId
                  ? void openIntake(row.id).catch((error) => setNotice(errorMessage(error)))
                  : router.replace(`/client/dealer-intakes?intake=${encodeURIComponent(row.id)}`, { scroll: false })}>
                <strong>{row.business_name || row.full_name}</strong>
                <span>{row.status} | {new Date(row.updated_at).toLocaleDateString()}</span>
              </button>
            ))}
          </div>
        </aside>
        <section style={{ ...panel(), flex: "4 1 620px" }}>
          {detail?.room_pin_setup_required ? <IntakeRoomPinGate key={detail.intake.id} locale={(detail.communication_locale ?? detail.intake.preferred_language) === "es" ? "es" : "en"} onSave={async (pin) => { await authed(`/buckets/client/intakes/${detail.intake.id}/secure-room`, { method: "POST", body: JSON.stringify({ new_passcode: pin }) }); if (activeIntake.current === detail.intake.id) await openIntake(detail.intake.id); }} /> : detail ? (
            <div style={{ display: "grid", gap: 16 }}>
              <div style={summary}>
                <div>
                  <h2 style={sectionTitle}>{detail.intake.business_name || detail.intake.full_name}</h2>
                  <p style={muted()}>{detail.files.length} uploaded | {missingDocs(detail).length} missing</p>
                </div>
                <span style={statusPill()}>{detail.intake.status}</span>
              </div>
              {bankingUrl ? <div style={box()}>
                <h3 style={smallTitle}>{spanish ? "Banca comercial" : "Business banking"}</h3>
                <p style={muted()}>{spanish ? "Abra su sala segura con el PIN de esta solicitud para autorizar el acceso de solo lectura con Plaid o renovar una conexión existente." : "Use this application's PIN to open your secure room. There you can authorize read-only access through Plaid or renew an existing connection."}</p>
                <a className="btn pri" style={{ justifySelf: "start", whiteSpace: "normal" }} href={bankingUrl} referrerPolicy="no-referrer">{spanish ? "Conectar o administrar bancos" : "Connect or manage banks"}</a>
              </div> : null}
              {detail.capital_readiness ? <CapitalReadinessSnapshotView snapshot={detail.capital_readiness} locale={spanish ? "es" : "en"} clientSafe /> : null}
              <SecureSsnPanel key={detail.intake.id} endpoint={`/secure-ssns/account/${detail.intake.id}`} getToken={getToken} />
              <div style={twoCol}>
                <div style={box()}>
                  <h3 style={smallTitle}>Required documents</h3>
                  {detail.requested_documents.map((doc) => {
                    const needsAction = clientRequestedDocumentNeedsAction(doc, detail.files);
                    const hasLockedFile = detail.files.some((file) => (file.requested_document_id === doc.id || file.id === doc.source_file_id) && file.is_password_protected);
                    return (
                    <div key={doc.id} style={docRow()}>
                      <span>{hasLockedFile ? <span aria-label="Password required" title="This file is password-protected.">🔒 </span> : null}{doc.name}</span>
                      <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <strong>{needsAction ? doc.request_kind === "unlocked_copy" ? "Unlocked copy needed" : "Needed" : "Uploaded"}</strong>
                        {needsAction && (doc.category === "Personal Financials" || doc.category === "Debts") ? (
                          <button
                            type="button"
                            onClick={() => setDraftingDocKind(doc.category === "Personal Financials" ? "pfs" : "debt_schedule")}
                            style={fillOnlineLink()}
                          >
                            Fill out online instead
                          </button>
                        ) : null}
                      </span>
                    </div>
                    );
                  })}
                </div>
                <div style={box()}>
                  <h3 style={smallTitle}>Upload more files</h3>
                  <input ref={fileInputRef} type="file" style={{ width: "100%", minWidth: 0 }} multiple onChange={(event) => addFiles(event.target.files)} />
                  <div style={{ display: "grid", gap: 8, marginTop: 10 }}>
                    {queuedFiles.map((item) => (
                      <div key={item.id} style={fileRow()}>
                        <span>{item.file.name}</span>
                        <select value={item.requestedDocumentId} onChange={(event) => setQueuedFiles((current) => current.map((file) => (file.id === item.id ? { ...file, requestedDocumentId: event.target.value, requiresRetarget: event.target.value ? false : file.requiresRetarget } : file)))}>
                          <option value="" disabled={Boolean(item.requiresRetarget)}>{item.requiresRetarget ? "Choose the current request..." : "Unmatched"}</option>
                          {detail.requested_documents.map((doc) => <option key={doc.id} value={doc.id}>{doc.name}</option>)}
                        </select>
                        <small>{item.message || item.status}</small>
                      </div>
                    ))}
                  </div>
                  <ActionIcon icon={"upload"} label="Upload files" style={primary()} disabled={busy || !queuedFiles.some(clientQueuedUploadCanSubmit)} onClick={() => uploadQueued().catch((error) => setNotice(errorMessage(error)))} />
                </div>
              </div>
              <div style={box()}>
                <h3 style={smallTitle}>Ask AI</h3>
                <div style={messagesBox}>
                  {messages.map((message, index) => {
                    const actions = detail.chat_actions?.filter((action) => action.source_message_id === message.id) || [];
                    return (
                      <div key={message.id || `${message.role}-${index}`} style={message.role === "assistant" ? assistant() : userBubble()}>
                        <span>{message.content}</span>
                        {message.role === "assistant" && actions.length ? (
                          <div style={chatActions()}>
                            {actions.map((action) => <button key={action.id} type="button" style={chatActionButton(action.action_type)} disabled={actionBusy === action.id || action.status === "disabled" || action.status === "expired"} onClick={() => void executeChatAction(action)}>{actionBusy === action.id ? "Working..." : action.label}{action.action_type === "open_worksheet" && actionBusy !== action.id ? <span aria-hidden="true"> ↗</span> : null}</button>)}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
                <div style={composer}>
                  <input style={input()} value={chatText} onChange={(event) => setChatText(event.target.value)} placeholder="Ask what is still needed..." />
                  <button style={primary()} disabled={busy || !chatText.trim()} onClick={() => sendChat().catch((error) => setNotice(errorMessage(error)))}>
                    Send
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div style={box()}>{notice}</div>
          )}
          {notice && detail ? <div style={noticeBox()}>{notice}</div> : null}
        </section>
      </div>
      <PfsFormModal
        open={draftingDocKind === "pfs"}
        onClose={() => setDraftingDocKind(null)}
        ownerDefaultName={detail?.intake.full_name}
        busy={draftBusy}
        error={draftError}
        onSubmit={submitPfsForm}
      />
      <DebtScheduleFormModal
        open={draftingDocKind === "debt_schedule"}
        onClose={() => setDraftingDocKind(null)}
        businessNameDefault={detail?.intake.business_name ?? undefined}
        busy={draftBusy}
        error={draftError}
        onSubmit={submitDebtScheduleForm}
      />
    </main>
  );
}

function missingDocs(detail: IntakeDetail): RequestedDoc[] {
  return detail.requested_documents.filter((doc) => doc.required && clientRequestedDocumentNeedsAction(doc, detail.files));
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong.";
}

const page = (): CSSProperties => ({ padding: "clamp(10px, 3vw, 32px)", minHeight: "100vh", background: V.bg, color: V.ink });
const header: CSSProperties = { maxWidth: 1320, margin: "0 auto 18px" };
const eyebrow = (): CSSProperties => ({ color: V.ink3, fontSize: 12, fontWeight: 900, letterSpacing: 0, textTransform: "uppercase" });
const title: CSSProperties = { margin: "4px 0", fontSize: 34, letterSpacing: 0 };
const muted = (): CSSProperties => ({ margin: 0, color: V.ink3 });
const grid: CSSProperties = { maxWidth: 1320, margin: "0 auto", display: "flex", flexWrap: "wrap", gap: 16, alignItems: "start" };
const panel = (): CSSProperties => ({ flex: "1 1 260px", minWidth: 0, overflowWrap: "anywhere", background: V.surface, border: `1px solid ${V.line}`, borderRadius: 18, padding: 18, boxShadow: V.shadow });
const sectionTitle: CSSProperties = { margin: 0, fontSize: 20 };
const rowButton = (): CSSProperties => ({ border: `1px solid ${V.line}`, background: V.surface, borderRadius: 12, padding: 12, display: "grid", gap: 4, textAlign: "left", cursor: "pointer", color: V.ink });
const activeRow = (): CSSProperties => ({ ...rowButton(), borderColor: V.petrol, background: V.petrolSoft });
const summary: CSSProperties = { display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 12, alignItems: "center" };
const statusPill = (): CSSProperties => ({ border: `1px solid ${V.lineStrong}`, borderRadius: 999, padding: "8px 12px", fontWeight: 800, color: V.ink2 });
const twoCol: CSSProperties = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 280px), 1fr))", gap: 14 };
const box = (): CSSProperties => ({ border: `1px solid ${V.line}`, borderRadius: 14, padding: 14, background: V.surface2, display: "grid", gap: 10 });
const smallTitle: CSSProperties = { margin: 0, fontSize: 15 };
const docRow = (): CSSProperties => ({ display: "flex", justifyContent: "space-between", gap: 10, borderBottom: `1px solid ${V.line}`, padding: "8px 0" });
const fillOnlineLink = (): CSSProperties => ({ background: "none", border: "none", color: V.petrol, fontSize: 12, fontWeight: 700, cursor: "pointer", padding: 0, textDecoration: "underline" });
const fileRow = (): CSSProperties => ({ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 8, alignItems: "center", border: `1px solid ${V.line}`, borderRadius: 10, padding: 8, background: V.surface });
const primary = (): CSSProperties => ({ border: 0, borderRadius: 999, minHeight: 40, padding: "0 16px", background: V.ink, color: V.inverse, fontWeight: 900, cursor: "pointer" });
const messagesBox: CSSProperties = { display: "flex", flexDirection: "column", gap: 8, maxHeight: 280, overflowY: "auto" };
const assistant = (): CSSProperties => ({ alignSelf: "flex-start", maxWidth: "80%", border: `1px solid ${V.line}`, background: V.brandSoft, color: V.ink, borderRadius: 14, padding: 12, lineHeight: 1.4 });
const userBubble = (): CSSProperties => ({ alignSelf: "flex-end", maxWidth: "80%", background: V.ink, color: V.inverse, borderRadius: 14, padding: 12, lineHeight: 1.4 });
const composer: CSSProperties = { display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", gap: 8 };
const input = (): CSSProperties => ({ border: `1px solid ${V.lineStrong}`, borderRadius: 999, padding: "0 14px", minHeight: 40, outline: "none" });
const noticeBox = (): CSSProperties => ({ border: `1px solid ${V.warn}`, background: V.warnBg, color: V.warn, borderRadius: 12, padding: 12, marginTop: 12 });
const chatActions = (): CSSProperties => ({ display: "flex", flexWrap: "wrap", gap: 7, marginTop: 10, paddingTop: 10, borderTop: `1px solid ${V.line}` });
// `email_template` stays the filled primary; `open_worksheet` gets an outline
// on a light tint (mirrors IntakeChatActions.tsx); everything else is unchanged.
const chatActionButton = (actionType: ChatAction["action_type"]): CSSProperties => {
  const primaryAction = actionType === "email_template";
  const worksheet = actionType === "open_worksheet";
  return {
    border: `1px solid ${primaryAction || worksheet ? V.petrol : V.lineStrong}`,
    borderRadius: 8,
    minHeight: 34,
    padding: "0 11px",
    background: primaryAction ? V.petrol : worksheet ? V.petrolSoft : V.surface,
    color: primaryAction ? V.inverse : worksheet ? V.petrol : V.ink,
    fontSize: 12,
    fontWeight: 800,
    cursor: "pointer",
  };
};
