"use client";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { Btn, Callout, Card, Field, Input, PageHeader, Select, Textarea } from "@/components/ds";
import { ActionIcon } from "@/components/ds/ActionIcon";
import { PartnerFileCompensationDialog } from "./PartnerFileCompensationDialog";
import { fileCompensationSource, partnerTermsLabel, type FileCompensationRead } from "@/lib/partnerFileCompensation";
import { Drawer } from "@/components/ds/Drawer";
import { DocumentFileSelect } from "@/components/ds/DocumentFileSelect";
import { Tabs } from "@/components/design-system/Tabs";
import { useSessionActivity } from "@/components/shell/SessionActivityProvider";
import type { BucketFileReview } from "@/components/buckets/BucketFileReviewPanel";
import { settlementCents } from "@/lib/partnerCompensationInput";
import { partnerDate, partnerMoney, type PartnerAgreement, type PartnerEarning, type PartnerEarnings } from "@/lib/partnerWorkspace";
import styles from "./PartnerCompensationDesk.module.css";
import { partnerDraftTaskCall } from "@/lib/partnerDraftTask";
import { TaxPartnerClientEvidence } from "./TaxPartnerClientEvidence";
import { TaxPartnerOperations } from "./TaxPartnerOperations";

type Api = ReturnType<typeof useAuthedApi>;
type Company = { id: string; name: string };
type Program = { program_key: string; name: string };
type Application = { id: string; company_name: string; firm_type: string; specialties: string[]; geographic_states: string[]; contact_name: string; contact_title?: string; contact_email: string; contact_phone: string; notes?: string; status: string; created_at: string };
type Evidence = { id: string; file_name?: string; filename?: string; created_at: string; content_hash: string; bucket_id: string; preview_path?: string };
type Tab = "earnings" | "agreements" | "applications" | "payouts" | "referrals";
type Dialog = { key: string; type: "agreement" } | { key: string; type: "revoke"; row: PartnerAgreement } | { key: string; type: "settlement" | "ledger" | "collection" | "terms" | "closing" | "permission"; row: PartnerEarning };
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const message = (error: unknown) => error instanceof Error ? error.message : "The operation could not be completed. Refresh and try again.";
const rate = partnerTermsLabel;

export function PartnerCompensationDesk({ authScope }: { authScope: string }) {
  const rawApi = useAuthedApi(), viewer = useCurrentUser(), queryClient = useQueryClient();
  const api = useMemo(() => partnerDraftTaskCall(rawApi, queryClient, viewer), [rawApi, queryClient, viewer]);
  const [company, setCompany] = useState("");
  const [tab, setTab] = useState<Tab>("earnings");
  const companies = useQuery({ queryKey: ["partner-compensation-companies", authScope], queryFn: ({ signal }) => api<{ items: Company[] }>("/partner-workspace/companies", { signal }) });
  return <div className={styles.desk}>
    <PageHeader className={styles.heading} title="Partner operations" lede="Firm agreements, partner earnings and application review." actions={<ActionIcon icon="refresh" label="Refresh firms" busy={companies.isFetching} onClick={() => void companies.refetch()} />} />
    <div className={styles.toolbar}><Tabs<Tab> value={tab} onChange={setTab} variant="underline" options={[{ id: "earnings", label: "Earnings" }, { id: "agreements", label: "Agreements" }, { id: "applications", label: "Firm applications" }, { id: "payouts", label: "Payouts" }, { id: "referrals", label: "Local referrals" }]} />{(tab === "earnings" || tab === "agreements") ? <div className={styles.firm}><Select aria-label="Partner firm" value={company} onChange={event => setCompany(event.target.value)}><option value="">Choose a firm</option>{companies.data?.items.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></div> : null}</div>
    {companies.isError ? <Callout tone="bad">{message(companies.error)}</Callout> : null}
    {tab === "payouts" || tab === "referrals" ? <TaxPartnerOperations key={`${authScope}:${tab}`} authScope={authScope} api={api} mode={tab} companies={companies.data?.items || []} settlement={(row, close, saved) => <SettlementForm key={row.intake_id} api={api} row={row} onClose={close} onSaved={saved} />} /> : tab === "applications" ? <ApplicationReview authScope={authScope} api={api} /> : company ? <FirmCompensation key={`${authScope}:${company}`} api={api} authScope={authScope} company={company} tab={tab} /> : <Card><p className={styles.empty}>Choose a firm to review its signed compensation terms and earnings.</p></Card>}
  </div>;
}

function FirmCompensation({ api: baseApi, authScope, company, tab }: { api: Api; authScope: string; company: string; tab: "earnings" | "agreements" }) {
  const queryClient = useQueryClient();
  const activity = useSessionActivity();
  const mounted = useRef(true), termsWrite = useRef(false), writeLifetime = useRef<AbortController | null>(new AbortController());
  const [dialog, setDialog] = useState<Dialog | null>(null), [error, setError] = useState(""), [success, setSuccess] = useState(""), [pending, setPending] = useState<string | null>(null);
  const [offset, setOffset] = useState(0);
  const api: Api = async <T,>(path: string, options = {}) => {
    // Query/form cancellation owns a supplied signal, including StrictMode replay.
    if ((options as { signal?: AbortSignal }).signal) return baseApi<T>(path, options);
    const controller = writeLifetime.current;
    if (!controller || controller.signal.aborted || !mounted.current) throw new DOMException("The active firm changed.", "AbortError");
    const result = await baseApi<T>(path, { ...options, signal: (options as { signal?: AbortSignal }).signal ?? controller.signal });
    if (controller.signal.aborted || !mounted.current || writeLifetime.current !== controller) throw new DOMException("The active firm changed.", "AbortError");
    return result;
  };
  const dataKey = ["partner-compensation", authScope, company];
  const earnings = useQuery({ queryKey: [...dataKey, "earnings", offset], queryFn: ({ signal }) => api<PartnerEarnings>(`/partner-workspace/earnings?company_id=${company}&limit=25&offset=${offset}`, { signal }) });
  const agreements = useQuery({ queryKey: [...dataKey, "agreements"], queryFn: ({ signal }) => api<{ items: PartnerAgreement[] }>(`/partner-workspace/agreements?company_id=${company}`, { signal }) });
  useEffect(() => { mounted.current = true; const controller = writeLifetime.current && !writeLifetime.current.signal.aborted ? writeLifetime.current : new AbortController(); writeLifetime.current = controller; return () => { mounted.current = false; controller.abort(); if (writeLifetime.current === controller) writeLifetime.current = null; }; }, []);
  useEffect(() => { if (!success) return; const timer = setTimeout(() => setSuccess(""), 3000); return () => clearTimeout(timer); }, [success]);
  function notify(text: string) { if (!mounted.current) return; setSuccess(text); setError(""); activity.add?.({ id: crypto.randomUUID(), title: "Partner operations saved", body: text, href: "/admin/partner-compensation" }); }
  async function refresh() { await queryClient.invalidateQueries({ queryKey: dataKey }); }
  function saved(key: string, text: string) { if (!mounted.current) return; setDialog(current => current?.key === key ? null : current); notify(text); void refresh(); }
  async function commitFileTerms(row: PartnerEarning, body: Record<string, unknown>, amend: boolean) {
    const controller = writeLifetime.current;
    const current = () => Boolean(controller && !controller.signal.aborted && writeLifetime.current === controller && mounted.current);
    if (!current() || termsWrite.current || pending) throw new DOMException("The active firm or operation changed.", "AbortError");
    termsWrite.current = true; setPending(row.intake_id); setError("");
    try {
      const path = `/partner-workspace/leads/${encodeURIComponent(row.intake_id)}/compensation`;
      let result = await api<FileCompensationRead>(amend ? `/partner-workspace/earnings/${encodeURIComponent(row.intake_id)}/reconcile` : path, { method: amend ? "POST" : "PATCH", body: JSON.stringify(body), signal: controller!.signal });
      if (!current()) throw new DOMException("The active firm changed.", "AbortError");
      if (amend) {
        notify("Saved file terms applied to recorded earnings. Paid amounts are unchanged."); void refresh();
        result = await api<FileCompensationRead>(path, { signal: controller!.signal });
      }
      if (!current()) throw new DOMException("The active firm changed.", "AbortError");
      if (result.intake_id !== row.intake_id || result.company_id !== company) throw new Error("The file or firm changed. Refresh before continuing.");
      if (!amend) notify(result.deduplicated && result.saved_version != null && result.saved_version < result.expected_version ? "Earlier file-terms save confirmed; newer current terms loaded." : "Working file compensation terms saved.");
      void refresh(); return result;
    } catch (cause) { if (current()) setError(message(cause)); throw cause; }
    finally { if (current()) { termsWrite.current = false; setPending(null); } }
  }
  async function reconcile(row: PartnerEarning) {
    if (pending || termsWrite.current) return; const operation = crypto.randomUUID(); setPending(row.intake_id); setError("");
    try { await api(`/partner-workspace/earnings/${row.intake_id}/reconcile`, { method: "POST", body: JSON.stringify({ idempotency_key: operation, reason: "Staff reconciled verified funding and fee collection evidence" }) }); if (mounted.current) { notify("Partner earnings reconciled against current funding and collection evidence."); await refresh(); } }
    catch (reason) { if (mounted.current) setError(message(reason)); }
    finally { if (mounted.current) setPending(null); }
  }
  const summary = earnings.data?.summary;
  return <>
    {error || earnings.isError || agreements.isError ? <Callout tone="bad">{error || message(earnings.error || agreements.error)}</Callout> : null}
    {success ? <Callout tone="ok">{success}</Callout> : null}
    <div className={styles.actions}>{tab === "agreements" ? <ActionIcon icon="plus" label="Add signed compensation agreement" tone="pri" onClick={() => setDialog({ key: crypto.randomUUID(), type: "agreement" })} /> : null}<ActionIcon icon="refresh" label="Refresh partner earnings and agreements" busy={earnings.isFetching || agreements.isFetching} onClick={() => void refresh()} /></div>
    {tab === "earnings" ? <>
      <div className={styles.metrics}>{[["Projected", summary?.projected_cents], ["Earned", summary?.earned_cents], ["Paid", summary?.paid_cents], ["Outstanding", summary?.outstanding_cents]].map(([label, value]) => <div className={styles.metric} key={String(label)}><span>{label}</span><strong>{partnerMoney(typeof value === "number" ? value : null, true)}</strong></div>)}</div>
      <p className={styles.note}>Per-file terms set the working projection. Earning compensation requires eligible signed firm terms and verified funding. Legacy agreements may also require QC collection. Applying changed terms is a separate earnings adjustment. Payment entries record settlements made outside this screen; they do not transfer money.</p>
      {summary?.unknown_count ? <Callout tone="warn">{summary.unknown_count} file(s) need configured working terms or a complete calculation basis. Known projected amounts: {partnerMoney(summary.known_projected_cents, true)}.</Callout> : null}
      <Card><div className={styles.scroll}><table className={styles.table}><thead><tr><th>Client file / current terms</th><th>Projected</th><th>Earned</th><th>Paid / outstanding</th><th>Actions</th></tr></thead><tbody>{earnings.data?.items.map(row => <tr key={row.intake_id}><td><strong><a href={`/admin/ai-underwriter-leads?lead=${encodeURIComponent(row.intake_id)}`}>{row.business_name || "Client file"}</a></strong><small>{rate(row)}</small><small>{fileCompensationSource(row.compensation_source, row.compensation_terms_version)}</small><small>{row.requires_review ? "Review required" : row.agreement_status?.replaceAll("_", " ")}</small></td><td>{partnerMoney(row.projected_cents, true)}</td><td>{partnerMoney(row.earned_cents, true)}</td><td>{partnerMoney(row.paid_cents, true)}<small>{partnerMoney(row.outstanding_cents, true)} outstanding</small></td><td><div className={styles.actions}><ActionIcon icon="pencil" label={`Edit file compensation for ${row.business_name || "file"}`} disabled={Boolean(pending)} onClick={() => setDialog({ key: crypto.randomUUID(), type: "terms", row })} /><ActionIcon icon="refresh" label={`Reconcile earnings for ${row.business_name || "file"}`} busy={pending === row.intake_id} disabled={Boolean(pending)} onClick={() => void reconcile(row)} /><ActionIcon icon="link" label={`Match collected fees for ${row.business_name || "file"}`} onClick={() => setDialog({ key: crypto.randomUUID(), type: "collection", row })} /><ActionIcon icon="check" label={`Review signed closing evidence for ${row.business_name || "file"}`} onClick={() => setDialog({ key: crypto.randomUUID(), type: "closing", row })} /><ActionIcon icon="lock" label={`Review client permission for ${row.business_name || "file"}`} onClick={() => setDialog({ key: crypto.randomUUID(), type: "permission", row })} /><ActionIcon icon="dollar" label={`Record settlement for ${row.business_name || "file"}`} disabled={!row.id} onClick={() => setDialog({ key: crypto.randomUUID(), type: "settlement", row })} /><ActionIcon icon="history" label={`View earnings ledger for ${row.business_name || "file"}`} onClick={() => setDialog({ key: crypto.randomUUID(), type: "ledger", row })} /></div></td></tr>)}</tbody></table></div>{earnings.isLoading ? <p role="status">Loading partner earnings…</p> : !earnings.data?.items.length ? <p className={styles.empty}>No client files in this firm’s earnings view.</p> : null}<div className={styles.actions}><Btn disabled={offset === 0 || earnings.isFetching} onClick={() => setOffset(value => Math.max(0, value - 25))}>Previous</Btn><span className={styles.note}>{earnings.data?.total ?? 0} files</span><Btn disabled={earnings.isFetching || offset + 25 >= (earnings.data?.total ?? 0)} onClick={() => setOffset(value => value + 25)}>Next</Btn></div></Card>
    </> : <Card><div className={styles.scroll}><table className={styles.table}><thead><tr><th>Program</th><th>Partner compensation</th><th>Effective period</th><th>Status</th><th>Actions</th></tr></thead><tbody>{agreements.data?.items.map(row => <tr key={row.id}><td>{row.program_key}</td><td>{rate(row)}</td><td>{partnerDate(row.effective_from)}<small>{row.effective_to ? `Through ${partnerDate(row.effective_to)}` : "No scheduled end"}</small></td><td>{row.status || "approved"}<small>Signed {partnerDate(row.signed_on)}</small></td><td><ActionIcon icon="x" label={`Revoke ${row.program_key} compensation agreement`} disabled={row.status !== "approved"} tone="danger" onClick={() => setDialog({ key: crypto.randomUUID(), type: "revoke", row })} /></td></tr>)}</tbody></table></div>{!agreements.isLoading && !agreements.data?.items.length ? <p className={styles.empty}>No signed compensation agreement configured. Add reviewed firm terms to establish earning eligibility. Staff can prepare working per-file projections separately.</p> : null}</Card>}
    {dialog?.type === "closing" || dialog?.type === "permission" ? <TaxPartnerClientEvidence key={dialog.key} api={api} authScope={authScope} intakeId={dialog.row.intake_id} mode={dialog.type} onClose={() => setDialog(null)} onSaved={text => saved(dialog.key, text)} /> : dialog?.type === "terms" ? <PartnerFileCompensationDialog key={dialog.key} intakeId={dialog.row.intake_id} companyId={company} businessName={dialog.row.business_name} onClose={() => setDialog(null)} commit={(body, amend) => commitFileTerms(dialog.row, body, amend)} /> : dialog?.type === "agreement" ? <AgreementForm key={dialog.key} api={api} authScope={authScope} company={company} onClose={() => setDialog(null)} onSaved={text => saved(dialog.key, text)} /> : dialog?.type === "revoke" ? <AgreementRevoke key={dialog.key} api={api} row={dialog.row} onClose={() => setDialog(null)} onSaved={text => saved(dialog.key, text)} /> : dialog?.type === "collection" ? <CollectionEvidenceForm key={dialog.key} api={api} row={dialog.row} authScope={authScope} onClose={() => setDialog(null)} onSaved={text => saved(dialog.key, text)} /> : dialog?.type === "settlement" ? <SettlementForm key={dialog.key} api={api} row={dialog.row} onClose={() => setDialog(null)} onSaved={text => saved(dialog.key, text)} /> : dialog?.type === "ledger" ? <Drawer open title="Partner earnings ledger" sub={dialog.row.business_name} onClose={() => setDialog(null)} width="md"><p className={styles.note}>{rate(dialog.row)}</p><ul className={styles.ledger}>{dialog.row.ledger?.map(entry => <li key={entry.id}><strong>{entry.kind.replaceAll("_", " ")} · {partnerMoney(entry.amount_cents, true)}</strong><small>{partnerDate(entry.occurred_on)} · {entry.reference || "Funding / collection reconciliation"}</small><small>{entry.reason}</small></li>)}</ul>{!dialog.row.ledger?.length ? <p className={styles.empty}>No earned or settlement events have been recorded.</p> : null}</Drawer> : null}
  </>;
}

function AgreementForm({ api, authScope, company, onClose, onSaved }: { api: Api; authScope: string; company: string; onClose: () => void; onSaved: (text: string) => void }) {
  const [program, setProgram] = useState(""), [fileId, setFileId] = useState(""), [method, setMethod] = useState<"percent" | "fixed" | "ratio">("percent"), [basis, setBasis] = useState("funded_principal"), [value, setValue] = useState(""), [signed, setSigned] = useState(""), [from, setFrom] = useState(today), [to, setTo] = useState(""), [collected, setCollected] = useState(true), [confirmed, setConfirmed] = useState(false), [reason, setReason] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState(""), [vault, setVault] = useState<{ manage_href: string; can_upload: boolean } | null>(null), [vaultBusy, setVaultBusy] = useState(false);
  const latch = useRef(false), alive = useRef(false);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const programs = useQuery({ queryKey: ["partner-compensation-programs", authScope], queryFn: ({ signal }) => api<{ items: Program[] }>("/partner-workspace/programs", { signal }) });
  const evidence = useQuery({ queryKey: ["partner-compensation-evidence", authScope, company], queryFn: ({ signal }) => api<{ items: Evidence[] }>(`/partner-workspace/agreement-evidence?company_id=${company}`, { signal }) });
  const options = (evidence.data?.items || []).map(row => ({ id: row.id, fileName: row.file_name || row.filename || "Signed agreement", uploadedAt: row.created_at, contentType: "application/pdf", contentHash: row.content_hash, bucketId: row.bucket_id, previewPath: row.preview_path }));
  async function prepareVault() {
    if (vaultBusy) return; setVaultBusy(true); setError("");
    try { const result = await api<{ manage_href: string; can_upload: boolean }>(`/partner-workspace/agreement-evidence/vault?company_id=${company}`, { method: "POST" }); if (alive.current) { setVault(result); await evidence.refetch(); } }
    catch (problem) { if (alive.current) setError(message(problem)); }
    finally { if (alive.current) setVaultBusy(false); }
  }
  async function preview(file: { previewPath?: string | null }, signal: AbortSignal): Promise<BucketFileReview> {
    if (!file.previewPath) throw new Error("This agreement has no preview available. Refresh the document list.");
    const result = await api<{ url: string; file: BucketFileReview["file"] }>(file.previewPath, { signal });
    return { file: result.file, preview_url: result.url, annotations: [] };
  }
  async function submit(event: FormEvent) {
    event.preventDefault(); if (latch.current) return;
    const file = evidence.data?.items.find(item => item.id === fileId), amount = Number(value);
    if (!file || !/^[a-f0-9]{64}$/i.test(file.content_hash) || !program || !signed || !from || !confirmed || (method !== "ratio" && (!value.trim() || !Number.isFinite(amount) || amount < 0 || method === "percent" && amount > 100)) || reason.trim().length < 5) { setError("Choose the signed agreement, program, dates, compensation terms and review confirmation."); return; }
    latch.current = true; setBusy(true); setError("");
    try { await api("/partner-workspace/agreements", { method: "POST", body: JSON.stringify({ company_id: company, program_key: program, signed_document_file_id: file.id, expected_content_hash: file.content_hash, signed_on: signed, effective_from: from, effective_to: to || null, method, basis: method === "ratio" ? "qc_origination_fee" : method === "fixed" ? "flat" : basis, value: method === "ratio" ? 0 : amount, require_qc_collected: method === "ratio" ? false : collected, ...(method === "ratio" ? { campaign_key: "tax-season-2027", share_numerator: 1, share_denominator: 3 } : {}), eligibility_confirmed: true, signed_agreement_reviewed: true, reason: reason.trim() }) }); onSaved("Signed firm compensation terms saved. Existing earned ledger entries remain versioned."); }
    catch (problem) { if (alive.current) setError(message(problem)); }
    finally { latch.current = false; if (alive.current) setBusy(false); }
  }
  return <Drawer open title="Firm compensation agreement" sub="Configure the reviewed, signed terms for this firm and program." onClose={onClose} width="md"><form className={styles.form} onSubmit={event => void submit(event)}>
    {error || evidence.isError || programs.isError ? <Callout tone="bad">{error || message(evidence.error || programs.error)}</Callout> : null}
    <Field label="Program"><Select aria-label="Program" value={program} onChange={event => setProgram(event.target.value)} disabled={busy} required><option value="">Choose a program</option>{programs.data?.items.map(row => <option key={row.program_key} value={row.program_key}>{row.name}</option>)}</Select></Field>
    <Field label="Signed firm agreement"><DocumentFileSelect value={fileId} options={options} onChange={setFileId} ariaLabel="Select signed firm compensation agreement" scopeKey={`${authScope}:${company}`} disabled={busy} loading={evidence.isFetching} loadPreview={preview} /></Field>
    <div className={styles.actions}>{vault?.can_upload && /^\/admin\/buckets\?bucket=[a-z0-9-]+$/i.test(vault.manage_href) ? <ActionIcon icon="upload" label="Open private firm agreement uploads" href={vault.manage_href} target="_blank" /> : <ActionIcon icon="upload" label="Prepare private firm agreement uploads" busy={vaultBusy} onClick={() => void prepareVault()} />}<ActionIcon icon="refresh" label="Refresh signed agreement files" busy={evidence.isFetching} onClick={() => void evidence.refetch()} /></div>
    {vault ? <p className={styles.note}>{vault.can_upload ? "Private firm vault ready. Open the upload icon to add the signed PDF, then refresh the file list. This vault is separate from client rooms." : "Ask a QC administrator to upload the signed PDF to this firm's private agreement vault, then refresh the file list."}</p> : !options.length && !evidence.isFetching ? <p className={styles.note}>No signed PDFs in the private firm agreement vault. Use the upload icon to prepare the vault.</p> : null}
    <div className={styles.grid}><Field label="Calculation"><Select aria-label="Calculation" value={method} onChange={event => setMethod(event.target.value as "percent" | "fixed" | "ratio")} disabled={busy}><option value="percent">Percentage</option><option value="fixed">Flat fee</option><option value="ratio">Tax season 2027 · 1/3 of QC origination</option></Select></Field>{method !== "ratio" ? <Field label={method === "percent" ? "Partner percentage" : "Partner fee, USD"}><Input aria-label={method === "percent" ? "Partner percentage" : "Partner fee, USD"} type="number" min="0" max={method === "percent" ? "100" : undefined} step={method === "percent" ? "0.0001" : "0.01"} value={value} onChange={event => setValue(event.target.value)} disabled={busy} required /></Field> : null}</div>
    {method === "percent" ? <Field label="Percentage basis"><Select aria-label="Percentage basis" value={basis} onChange={event => setBasis(event.target.value)} disabled={busy}><option value="funded_principal">Funded principal</option><option value="qc_collected_fees">QC collected fees</option></Select></Field> : null}
    <div className={styles.grid}><Field label="Agreement signed on"><Input aria-label="Agreement signed on" type="date" value={signed} max={today()} onChange={event => setSigned(event.target.value)} disabled={busy} required /></Field><Field label="Effective from"><Input aria-label="Effective from" type="date" value={from} onChange={event => setFrom(event.target.value)} disabled={busy} required /></Field><Field label="Effective through (optional)"><Input aria-label="Effective through (optional)" type="date" value={to} min={from} onChange={event => setTo(event.target.value)} disabled={busy} /></Field></div>
    {method === "ratio" ? <Callout tone="ok">Exact 1/3 of QC’s actual origination charge. Earned at verified funding; payout scheduled 3 U.S. banking business days after verified closing, once funding is confirmed. QC fee collection is not a prerequisite.</Callout> : <label className={styles.check}><input type="checkbox" checked={collected} onChange={event => setCollected(event.target.checked)} disabled={busy} />Earnings require verified QC fee collection in addition to verified funding.</label>}
    <Field label="Review / agreement reference"><Textarea aria-label="Review / agreement reference" value={reason} onChange={event => setReason(event.target.value)} disabled={busy} minLength={5} required /></Field>
    <label className={styles.check}><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} required disabled={busy} />I reviewed the signed agreement, the firm’s eligibility and the configured program, rate and calculation basis.</label>
    <div className={styles.footer}><Btn onClick={onClose}>Cancel</Btn><Btn type="submit" variant="pri" disabled={busy}>{busy ? "Saving…" : "Save firm terms"}</Btn></div>
  </form></Drawer>;
}

function SettlementForm({ api, row, onClose, onSaved }: { api: Api; row: PartnerEarning; onClose: () => void; onSaved: (text: string) => void }) {
  const [kind, setKind] = useState("payment"), [amount, setAmount] = useState(""), [date, setDate] = useState(today), [reference, setReference] = useState(""), [reason, setReason] = useState(""), [confirmed, setConfirmed] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const key = useRef(crypto.randomUUID()), latch = useRef(false), alive = useRef(false);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  async function submit(event: FormEvent) {
    event.preventDefault(); if (latch.current) return; const cents = settlementCents(amount);
    if (!cents || !row.id || !confirmed) { setError("Enter a positive amount with at most two decimal places and confirm the settlement evidence."); return; }
    latch.current = true; setBusy(true); setError("");
    try { await api(`/partner-workspace/payables/${row.id}/settlements`, { method: "POST", body: JSON.stringify({ expected_version: row.expected_version, idempotency_key: key.current, kind, amount_cents: cents, occurred_on: date, reference: reference.trim(), reason: reason.trim() }) }); onSaved("Partner settlement evidence recorded. No money was transferred by this action."); }
    catch (problem) { if (alive.current) setError(message(problem)); }
    finally { latch.current = false; if (alive.current) setBusy(false); }
  }
  return <Drawer open title="Record partner settlement" sub={row.business_name} onClose={onClose} width="md"><form onSubmit={event => void submit(event)} className={styles.form}>
    <p className={styles.note}>Record a verified external payment or a documented reversal. This action updates the ledger and does not send funds.</p>{error ? <Callout tone="bad">{error}</Callout> : null}
    <Field label="Ledger event"><Select aria-label="Ledger event" value={kind} onChange={event => setKind(event.target.value)} disabled={busy}><option value="payment">Payment made to the firm</option><option value="payment_reversal">Reverse a recorded payment</option><option value="earning_reversal">Reverse earned compensation</option></Select></Field>
    <div className={styles.grid}><Field label="Amount, USD"><Input aria-label="Amount, USD" value={amount} inputMode="decimal" onChange={event => setAmount(event.target.value)} disabled={busy} required /></Field><Field label="Event date"><Input aria-label="Event date" type="date" value={date} max={today()} onChange={event => setDate(event.target.value)} disabled={busy} required /></Field></div>
    <Field label="Payment / adjustment reference"><Input aria-label="Payment / adjustment reference" value={reference} onChange={event => setReference(event.target.value)} disabled={busy} minLength={2} required /></Field><Field label="Reason and supporting evidence"><Textarea aria-label="Reason and supporting evidence" value={reason} onChange={event => setReason(event.target.value)} disabled={busy} minLength={5} required /></Field>
    <label className={styles.check}><input type="checkbox" required checked={confirmed} onChange={event => setConfirmed(event.target.checked)} disabled={busy} />I verified the event and its supporting evidence.</label><div className={styles.footer}><Btn onClick={onClose}>Cancel</Btn><Btn variant="pri" type="submit" disabled={busy}>{busy ? "Recording…" : "Record event"}</Btn></div>
  </form></Drawer>;
}

function ApplicationReview({ api, authScope }: { api: Api; authScope: string }) {
  const [selected, setSelected] = useState<Application | null>(null), [success, setSuccess] = useState("");
  const list = useQuery({ queryKey: ["professional-partner-applications", authScope], queryFn: ({ signal }) => api<Application[]>("/partner-applications?application_status=pending", { signal }) });
  useEffect(() => { if (!success) return; const timeout = setTimeout(() => setSuccess(""), 3000); return () => clearTimeout(timeout); }, [success]);
  return <><div className={styles.actions}><ActionIcon icon="refresh" label="Refresh firm applications" busy={list.isFetching} onClick={() => void list.refetch()} /></div>{success ? <Callout tone="ok">{success}</Callout> : null}{list.isError ? <Callout tone="bad">{message(list.error)}</Callout> : null}<Card><div className={styles.scroll}><table className={styles.table}><thead><tr><th>Practice</th><th>Contact</th><th>Submitted</th><th>Actions</th></tr></thead><tbody>{list.data?.map(row => <tr key={row.id}><td><strong>{row.company_name}</strong><small>{row.firm_type.replaceAll("_", " ")}</small></td><td>{row.contact_name}<small>{row.contact_email}</small></td><td>{partnerDate(row.created_at)}</td><td><ActionIcon icon="pencil" label={`Review application for ${row.company_name}`} onClick={() => setSelected(row)} /></td></tr>)}</tbody></table></div>{!list.isLoading && !list.data?.length ? <p className={styles.empty}>No firm applications awaiting review.</p> : null}</Card>{selected ? <ApplicationDecision key={selected.id} api={api} row={selected} onClose={() => setSelected(null)} onSaved={text => { setSuccess(text); setSelected(current => current?.id === selected.id ? null : current); void list.refetch(); }} /> : null}</>;
}
function ApplicationDecision({ api, row, onClose, onSaved }: { api: Api; row: Application; onClose: () => void; onSaved: (text: string) => void }) {
  const [decision, setDecision] = useState("approved"), [notes, setNotes] = useState(""), [confirmed, setConfirmed] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const alive = useRef(false), latch = useRef(false); useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  async function submit(event: FormEvent) { event.preventDefault(); if (latch.current || !confirmed) return; latch.current = true; setBusy(true); setError(""); try { await api(`/partner-applications/${row.id}/decision`, { method: "POST", body: JSON.stringify({ decision, review_notes: notes.trim() }) }); onSaved(decision === "approved" ? "Firm approved and primary contact invitation requested. Signed access agreements are still required." : "Firm application denied with review notes."); } catch (problem) { if (alive.current) setError(message(problem)); } finally { latch.current = false; if (alive.current) setBusy(false); } }
  return <Drawer open title="Review firm application" sub={row.company_name} onClose={onClose} width="md"><form onSubmit={event => void submit(event)} className={styles.form}><p>{row.contact_name} · {row.contact_email}<br />{row.contact_phone}</p><p className={styles.note}>{row.firm_type.replaceAll("_", " ")} · {row.geographic_states.join(", ")}<br />{row.specialties.join(", ")}</p>{row.notes ? <Card>{row.notes}</Card> : null}{error ? <Callout tone="bad">{error}</Callout> : null}<Field label="Decision"><Select aria-label="Decision" value={decision} onChange={event => setDecision(event.target.value)} disabled={busy}><option value="approved">Approve firm and invite primary contact</option><option value="denied">Deny application</option></Select></Field><Field label="Practice / eligibility review notes"><Textarea aria-label="Practice / eligibility review notes" required minLength={5} value={notes} onChange={event => setNotes(event.target.value)} disabled={busy} /></Field><label className={styles.check}><input type="checkbox" required checked={confirmed} onChange={event => setConfirmed(event.target.checked)} disabled={busy} />I reviewed the firm identity, credentials and intended access. Approval sends an invitation; compensation requires a separate signed agreement.</label><div className={styles.footer}><Btn onClick={onClose}>Cancel</Btn><Btn type="submit" variant="pri" disabled={busy}>{busy ? "Saving…" : decision === "approved" ? "Approve and invite" : "Deny application"}</Btn></div></form></Drawer>;
}

function AgreementRevoke({ api, row, onClose, onSaved }: { api: Api; row: PartnerAgreement; onClose: () => void; onSaved: (text: string) => void }) {
  const [reason, setReason] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const alive = useRef(false), latch = useRef(false); useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  async function submit(event: FormEvent) { event.preventDefault(); if (latch.current) return; latch.current = true; setBusy(true); setError(""); try { await api(`/partner-workspace/agreements/${row.id}/revoke`, { method: "POST", body: JSON.stringify({ reason: reason.trim() }) }); onSaved("Firm agreement revoked. Existing earned and settlement records were retained."); } catch (problem) { if (alive.current) setError(message(problem)); } finally { latch.current = false; if (alive.current) setBusy(false); } }
  return <Drawer open title="Revoke firm compensation agreement" sub={row.program_key} onClose={onClose} width="md"><form onSubmit={event => void submit(event)} className={styles.form}><p className={styles.note}>Revoke these terms for future use. Existing earned compensation and payment history stay in the ledger.</p>{error ? <Callout tone="bad">{error}</Callout> : null}<Field label="Reason"><Textarea aria-label="Reason" required minLength={5} value={reason} onChange={event => setReason(event.target.value)} disabled={busy} /></Field><div className={styles.footer}><Btn onClick={onClose}>Cancel</Btn><Btn variant="pri" type="submit" disabled={busy}>{busy ? "Saving…" : "Revoke agreement"}</Btn></div></form></Drawer>;
}

type CollectionEvidence = { profile_id: string; current_funding: { id: string; version: number; actual_funded_amount: number; actual_funding_date: string } | null; obligations: { id: string; record_version: number; gross_fee_cents: number; collected_cents: number; complete: boolean; currency: string; label?: string; source_kind?: string; created_at?: string }[]; bindings: { id: string }[] };
function CollectionEvidenceForm({ api, row, authScope, onClose, onSaved }: { api: Api; row: PartnerEarning; authScope: string; onClose: () => void; onSaved: (text: string) => void }) {
  const [obligation, setObligation] = useState(""), [reason, setReason] = useState(""), [confirmed, setConfirmed] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const key = useRef(crypto.randomUUID()), alive = useRef(false), latch = useRef(false);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const evidence = useQuery({ queryKey: ["partner-collection-evidence", authScope, row.intake_id], queryFn: ({ signal }) => api<CollectionEvidence>(`/partner-workspace/earnings/${row.intake_id}/collection-evidence`, { signal }) });
  const funding = evidence.data?.current_funding;
  async function submit(event: FormEvent) {
    event.preventDefault(); if (latch.current) return;
    const selected = evidence.data?.obligations.find(item => item.id === obligation);
    if (!funding || !selected || !selected.complete || selected.currency.toUpperCase() !== "USD" || !confirmed) { setError("Choose collected USD fees and confirm they belong to the displayed funding event."); return; }
    latch.current = true; setBusy(true); setError("");
    try { await api(`/partner-workspace/earnings/${row.intake_id}/collection-evidence`, { method: "POST", body: JSON.stringify({ funding_confirmation_id: funding.id, expected_funding_version: funding.version, fee_obligation_id: selected.id, expected_obligation_version: selected.record_version, idempotency_key: key.current, eligibility_confirmed: true, reason: reason.trim() }) }); onSaved("Reviewed fee collection evidence linked to this funding event. Reconcile earnings to apply the agreed terms."); }
    catch (problem) { if (alive.current) setError(message(problem)); }
    finally { latch.current = false; if (alive.current) setBusy(false); }
  }
  return <Drawer open title="Match fee collection evidence" sub={row.business_name} onClose={onClose} width="md"><form className={styles.form} onSubmit={event => void submit(event)}>
    <p className={styles.note}>Link actual QC fee collection to this specific verified funding event. No amount override or new collection is created.</p>
    {error || evidence.isError ? <Callout tone="bad">{error || message(evidence.error)}</Callout> : null}
    {evidence.isLoading ? <p role="status">Loading funding and collection evidence…</p> : funding ? <Card><strong>Verified funding · {partnerMoney(funding.actual_funded_amount)}</strong><p className={styles.note}>{partnerDate(funding.actual_funding_date)}</p></Card> : <Callout tone="warn">A current verified funding event is required before matching collection evidence.</Callout>}
    <Field label="Collected QC fees"><Select aria-label="Collected QC fees" value={obligation} onChange={event => setObligation(event.target.value)} disabled={busy || !funding} required><option value="">Choose exact collection evidence</option>{evidence.data?.obligations.map(item => <option key={item.id} value={item.id} disabled={!item.complete || item.currency.toUpperCase() !== "USD"}>{item.label || item.source_kind || "QC fee obligation"} · {partnerMoney(item.collected_cents, true)} collected{item.created_at ? ` · ${partnerDate(item.created_at)}` : ""}{!item.complete ? " · incomplete" : ""}</option>)}</Select></Field>
    {!evidence.isLoading && !evidence.data?.obligations.length ? <p className={styles.note}>No eligible collection records are available for this financial file.</p> : null}
    <Field label="Evidence reference and review reason"><Textarea aria-label="Evidence reference and review reason" required minLength={5} value={reason} onChange={event => setReason(event.target.value)} disabled={busy} /></Field>
    <label className={styles.check}><input type="checkbox" required checked={confirmed} onChange={event => setConfirmed(event.target.checked)} disabled={busy} />I reviewed the source records and verified that these collected fees belong to the displayed funding event.</label>
    <div className={styles.footer}><Btn onClick={onClose}>Cancel</Btn><Btn type="submit" variant="pri" disabled={busy || !funding || !confirmed}>{busy ? "Saving…" : "Save evidence link"}</Btn></div>
  </form></Drawer>;
}
