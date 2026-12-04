"use client";

import { ActionIcon } from "@/components/ds/ActionIcon";
import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Btn, Callout, Loading, Panel, Select } from "@/components/ds";
import { PrivateFundingSchedulePanel } from "@/components/payments/PrivateFundingSchedulePanel";
import { useAuthedApi } from "@/hooks/useApi";
import { usePaymentCommand, usePaymentSummary } from "@/hooks/usePayments";
import { useProductionCall } from "@/lib/productionTrainingCall";
import { resolvePackage } from "@/production-package/client";
import { FiledAgreementAch } from "./FiledAgreementAch";
import { servicingPath, type ServicingDetail, type ServicingPayments } from "@/lib/loanServicing";
import styles from "@/app/loans/servicing.module.css";

type Ach = ServicingPayments["ach"];

function AgreementSelection({loanId, data, onLinked}: {loanId:string; data:Ach; onLinked:(data:ServicingPayments)=>void}) {
  const api = useAuthedApi();
  const [choice, setChoice] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const agreements = data.agreements || [];
  const selected = agreements.find((item) => item.production_term_sheet_id === choice);
  async function link(e:FormEvent) {
    e.preventDefault();
    if (lock.current || !selected?.eligible) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const updated = await api<ServicingPayments>(servicingPath + "/" + encodeURIComponent(loanId) + "/ach-agreement", {
        method:"POST", body:JSON.stringify({production_term_sheet_id:selected.production_term_sheet_id}),
      });
      onLinked(updated);
    } catch (problem) {setError(problem instanceof Error ? problem.message : "Could not link the agreement.");}
    finally {setBusy(false); lock.current = false;}
  }
  return <Panel title="Link the executed agreement" sub="Plaid ACH for this loan">
    <form className={styles.form} onSubmit={link}>
      <label>Executed servicing agreement<Select value={choice} disabled={busy} onChange={(e) => setChoice(e.target.value)}>
        <option value="">Choose an agreement</option>
        {agreements.map((item) => <option key={item.production_term_sheet_id} value={item.production_term_sheet_id}>
          {[item.creditor_name || "Agreement", item.agreement_reference, "v" + item.version].filter(Boolean).join(" · ")}
        </option>)}
      </Select></label>
      {selected && !selected.eligible && <Callout tone="warn">{selected.reason || "This agreement cannot be linked to this loan."}</Callout>}
      <p className={styles.hint}>The signed agreement establishes the collection schedule. The borrower then authorizes ACH for this loan.</p>
      {error && <div role="alert"><Callout tone="bad">{error}</Callout></div>}
      <div><Btn variant="pri" type="submit" disabled={!selected?.eligible || busy}>{busy ? "Linking…" : "Link agreement to loan"}</Btn></div>
    </form>
  </Panel>;
}

function DealerAgreement({ profileId }: { profileId: string }) {
  const call = useProductionCall();
  const router = useRouter();
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState("");
  const openingRef = useRef(false);
  async function openPackage() {
    if (openingRef.current) return;
    openingRef.current = true;
    setOpening(true);
    setError("");
    try {
      const pkg = await resolvePackage(call, profileId);
      router.push("/production-package/" + encodeURIComponent(pkg.id));
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "The dealer production package could not be opened.");
    } finally {
      openingRef.current = false;
      setOpening(false);
    }
  }
  return <div>
    <Btn variant="pri" disabled={opening} onClick={() => void openPackage()}>{opening ? "Opening package." : "Open dealer production package"}</Btn>
    {error && <div role="alert"><Callout tone="bad">{error}</Callout></div>}
  </div>;
}

export function LoanAch({loan, data, refresh, onLinked, onShowSchedule}: {loan:ServicingDetail; data:Ach; refresh:()=>void; onLinked:(data:ServicingPayments)=>void; onShowSchedule:()=>void}) {
  const sheetId = data.production_term_sheet_id;
  const version = data.production_term_sheet_version;
  const usable = data.eligible && !!sheetId && version != null;
  const summary = usePaymentSummary(loan.profile_id, usable, sheetId);
  const command = usePaymentCommand(loan.profile_id);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  if (data.next_action === "review_filed_agreement" || data.next_action === "manage_filed_plan") {
    return <FiledAgreementAch key={loan.id} loan={loan} planId={data.plan_id} refresh={refresh} onShowSchedule={onShowSchedule} />;
  }
  if (!sheetId && data.agreements?.some((item) => item.eligible)) return <AgreementSelection loanId={loan.id} data={data} onLinked={onLinked} />;
  if (!usable) return <div className={styles.stack}>
    <Callout tone="mut"><b>Plaid ACH unavailable for this loan.</b> {data.reason}</Callout>
    {data.next_action === "prepare_dealer_agreement" && <DealerAgreement profileId={loan.profile_id} />}
    {data.next_action === "record_manual_payment" && <div><Btn onClick={onShowSchedule}>Open installment schedule</Btn></div>}
  </div>;
  if (summary.isLoading) return <Loading>Reading ACH authorization.</Loading>;
  if (summary.isError || !summary.data) return <Callout tone="bad">Could not load ACH setup. <Btn onClick={() => void summary.refetch()}>Retry</Btn></Callout>;
  if ((summary.data.private_plan?.id ?? null) !== (data.plan_id ?? null)) return <Callout tone="warn">The payment plan changed. <ActionIcon icon="refresh" label="Refresh loan" onClick={() => {void summary.refetch(); refresh();}} /></Callout>;
  return <div className={styles.stack}>
    {message && <div role="status"><Callout tone="ok">{message}</Callout></div>}
    {error && <div role="alert"><Callout tone="bad">{error}</Callout></div>}
    <PrivateFundingSchedulePanel profileId={loan.profile_id} servicedTermSheet={{id:sheetId, version}} summary={summary.data} busy={command.isPending}
      onCommand={async (path, action, entityId, body, success) => {
        setMessage(""); setError("");
        try {
          await command.mutateAsync({path, action, entityId, body});
          setMessage(success || "ACH settings saved.");
          refresh();
          return true;
        } catch (problem) {
          setError(problem instanceof Error ? problem.message : "Could not update the ACH schedule.");
          return false;
        }
      }} />
  </div>;
}
