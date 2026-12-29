"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthedApi } from "@/hooks/useApi";
import { portalError, staffPath, type TransferInstructions } from "@/lib/loanPortal";
import { CustomerAccess } from "./CustomerAccess";
import { BankText } from "./BankDirections";
import { PrivateFile } from "./WireFiles";
import s from "./portal.module.css";
import styles from "./bank.module.css";

type Props = { id: string; userId: string };
type Document = { key: string; title: string; shared: boolean; version: string };
type List = { items: Document[] };
const methods = ["wire", "ach"] as const;
const labels = { wire: "Wire instructions", ach: "Bank ACH instructions" };

export function CustomerPortalSettings(props: Props) {
  return <div className={s.stack}>
    <CustomerAccess {...props} />
    <div className={s.portal + " " + s.staffSettings}>
      <Publisher {...props} />
      <Documents {...props} />
    </div>
  </div>;
}

function Publisher({ id, userId }: Props) {
  const api = useAuthedApi();
  const cache = useQueryClient();
  const queryKey = ["staff-loan-instructions", userId, id];
  const path = staffPath(id) + "/instructions";
  const query = useQuery({
    queryKey, queryFn: ({ signal }) => api<TransferInstructions>(path, { signal }),
    retry: false, gcTime: 0, refetchOnWindowFocus: "always",
  });
  const [draft, setDraft] = useState<TransferInstructions>();
  const [review, setReview] = useState(false);
  const [verified, setVerified] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const values = draft ?? query.data;
  const stale = draft && draft.version !== query.data?.version;
  const changed = draft && (draft.reporting_enabled !== query.data?.reporting_enabled ||
    methods.some(method => (draft[method]?.trim() || null) !== query.data?.[method]));
  function edit(value?: TransferInstructions) {
    setDraft(value);
    setReview(false);
    setVerified(false);
    setSaved(false);
    setError("");
  }
  async function publish() {
    if (!draft || !review || !verified || busy || stale || query.error) return;
    setBusy(true);
    setError("");
    try {
      const data = await api<TransferInstructions>(path, {
        method: "PUT", body: JSON.stringify({
          version: draft.version, reporting_enabled: draft.reporting_enabled,
          wire: draft.wire, ach: draft.ach, verified,
        }),
      });
      await cache.cancelQueries({ queryKey });
      cache.setQueryData(queryKey, data);
      edit();
      setSaved(true);
      for (const name of ["loan-portal-detail", "loan-instructions"]) {
        void cache.invalidateQueries({ queryKey: [name] });
      }
    } catch (err) {
      setError(portalError(err, "Couldn’t confirm the update. Refresh and verify the saved details before retrying."));
      setVerified(false);
      void query.refetch();
    } finally { setBusy(false); }
  }
  return <section className={s.card} aria-label="Transfer instructions">
    <header className={s.row}>
      <div className={s.tight}>
        <h2>{review ? "Review transfer instructions" : "Transfer instructions"}</h2>
        <p className={s.caption}>Only customers with access to this loan can see the published details.</p>
      </div>
      {!draft && values && !query.error && <button className={s.secondary} onClick={() => edit(values)}>Edit instructions</button>}
    </header>
    {query.error && <div role="alert" className={s.warning}>Couldn’t verify the latest details. <button className={s.textButton} onClick={() => void query.refetch()}>Retry</button></div>}
    {!query.error && !values && <p role="status">Checking publication status…</p>}
    {values && (!query.error || draft) && <>
      {saved && <p role="status" className={s.success}>Customer settings updated for this loan.</p>}
      {values.customer_reference && <p className={s.caption}>Loan reference shown to the customer · <strong translate="no">{values.customer_reference}</strong></p>}
      {stale && <p role="alert" className={s.warning}>Another administrator changed this loan. Cancel this draft and review the current details.</p>}
      {draft && !review ? <>
        <label className={s.check}><input type="checkbox" checked={values.reporting_enabled}
          onChange={event => setDraft({ ...values, reporting_enabled: event.target.checked })} />Enable transfer reporting</label>
        <p className={s.caption}>Pausing hides both sets of instructions and blocks new reports. Customers keep access to their schedule, history and support. Existing reports still need review.</p>
        <div className={styles.methods}>{methods.map(key => <label key={key}>{labels[key]}
          <textarea rows={9} aria-label={labels[key]} value={values[key] ?? ""} spellCheck={false} autoComplete="off"
            dir="ltr" onChange={event => setDraft({ ...values, [key]: event.target.value })}
            placeholder={["Bank name and address", "Beneficiary and address", "Account number and type",
              key === "ach" ? "ACH routing number" : "Wire routing number", "Memo or loan reference"].join("\n")} />
          <small>{values[key]?.length ?? 0} / 5,000 · Clear this field to withdraw these instructions.</small>
        </label>)}</div>
        <p className={s.notice}>Paste the exact customer-facing text for each method. Include the bank and beneficiary addresses, account details, correct routing number and payment reference. Never include login credentials, private notes or investor details.</p>
      </> : <>
        <div className={s.row}>
          <span className={s.tag} data-tone={values.reporting_enabled ? "ok" : undefined}>
            {values.reporting_enabled ? "Reporting enabled" : "Reporting paused"}
          </span>
          {!draft && values.updated_at && <small>Updated {new Date(values.updated_at).toLocaleString("en-US")}</small>}
        </div>
        {!values.reporting_enabled && <p className={s.warning}>Both methods are hidden. New payment reports are paused, including wires.</p>}
        <div className={styles.methods}>
          {methods.map(key => <section className={s.tight} key={key}>
            <div className={s.row}><h3>{labels[key]}</h3>
              <span className={s.tag}>{!values[key] ? (draft ? "Unpublished" : "Not published") :
                !values.reporting_enabled ? "Hidden" : draft ? "Ready to publish" : "Published"}</span>
            </div>
            {values[key] ? (draft ? <BankText value={values[key]} /> :
              <details key={values.version}><summary>Show saved details</summary><BankText value={values[key]} /></details>)
              : <p className={s.caption}>{key === "wire" ? "No wire details will appear." : "Customers can’t report bank ACH without published instructions."}</p>}
          </section>)}
        </div>
        {review && <label className={s.check}><input type="checkbox" checked={verified} disabled={busy}
          onChange={event => setVerified(event.target.checked)} />I verified the recipient, routing and account details for each method and reviewed what customers will see.</label>}
      </>}
      <p className={s.caption}>Customers can report wires already sent while reporting is enabled. Bank ACH is sent by the customer through their bank. In-app ACH debits stay locked.</p>
      {error && <p role="alert" className={s.error}>{error}</p>}
      {draft && <div className={s.actions}>
        {review ? <>
          <button className={s.primary} disabled={busy || !verified || stale || !!query.error} onClick={() => void publish()}>{busy ? "Publishing…" : "Publish changes"}</button>
          <button className={s.secondary} disabled={busy} onClick={() => edit(draft)}>Back to edit</button>
        </> : <button className={s.primary} disabled={!changed || stale || !!query.error || methods.some(key => (values[key]?.length ?? 0) > 5000)}
          onClick={() => {
            setDraft({ ...draft, wire: draft.wire?.trim() || null, ach: draft.ach?.trim() || null });
            setReview(true);
          }}>Review changes</button>}
        <button className={s.textButton} disabled={busy} onClick={() => edit()}>Cancel</button>
      </div>}
    </>}
  </section>;
}

function Documents({ id, userId }: Props) {
  const api = useAuthedApi();
  const cache = useQueryClient();
  const queryKey = ["staff-loan-customer-documents", userId, id];
  const path = staffPath(id) + "/customer-documents";
  const list = useQuery({
    queryKey, queryFn: ({ signal }) => api<List>(path, { signal }),
    retry: false, gcTime: 0, refetchOnWindowFocus: "always",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function toggle(item: Document) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const data = await api<List>(path + "/" + encodeURIComponent(item.key), {
        method: "PUT", body: JSON.stringify({ version: item.version, shared: !item.shared }),
      });
      await cache.cancelQueries({ queryKey });
      cache.setQueryData(queryKey, data);
      void cache.invalidateQueries({ queryKey: ["loan-portal-detail"] });
    } catch (err) {
      setError(portalError(err, "Couldn’t verify the document update. Check the current sharing status."));
      void list.refetch();
    } finally { setBusy(false); }
  }
  return <section className={s.card}>
    <div className={s.row}><h2>Customer documents</h2>
      <button className={s.textButton} disabled={busy || list.isFetching} onClick={() => void list.refetch()}>Refresh documents</button>
    </div>
    <p className={s.caption}>Customers can download their schedule, statements and receipts. Other PDFs stay private until you approve the exact copy. Changes to the file require a new review. Investor sharing is managed separately.</p>
    {list.error ? <p role="alert" className={s.warning}>Couldn’t load sharing status. Refresh documents to try again.</p>
      : !list.data ? <p role="status">Checking loan documents…</p>
      : list.data.items.length ? list.data.items.map(item => <DocumentReview key={item.key + item.version + item.shared}
          item={item} path={path + "/" + encodeURIComponent(item.key)} busy={busy} onToggle={() => void toggle(item)} />)
      : <p className={s.caption}>No additional PDFs are available for review.</p>}
    {error && <p className={s.error} role="alert">{error}</p>}
  </section>;
}

function DocumentReview({ item, path, busy, onToggle }: {
  item: Document; path: string; busy: boolean; onToggle: () => void;
}) {
  const [opened, setOpened] = useState(false);
  const [verified, setVerified] = useState(false);
  return <div className={s.divider}>
    <div className={s.row}>
      <h3>{item.title}</h3>
      <span className={s.tag} data-tone={item.shared ? "ok" : undefined}>{item.shared ? "Shared with customers" : "Private"}</span>
    </div>
    <PrivateFile path={path} filename="document-review.pdf" label="Review PDF" preview onPreview={() => setOpened(true)} />
    {!item.shared && <label className={s.check}><input type="checkbox" disabled={!opened || busy}
      checked={verified} onChange={e => setVerified(e.target.checked)} />I reviewed every page for investor names, creditor details and private information. This PDF is safe to share with customers.</label>}
    <div><button className={s.secondary} disabled={busy || (!item.shared && !verified)} onClick={onToggle}>
      {item.shared ? "Stop sharing" : "Share with customers"}
    </button></div>
  </div>;
}
