"use client";

import { ActionIcon } from "@/components/ds/ActionIcon";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Btn, Callout, Field, Loading, Panel, Select, Table, Td, Tr } from "@/components/ds";
import { LoanDocument } from "./LoanDocuments";
import { ExecutedContractPicker } from "@/components/servicing/ExecutedContractPicker";
import { PrivateFundingSchedulePanel, ServicingAuthorityEditor } from "@/components/payments/PrivateFundingSchedulePanel";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { usePaymentCommand, usePaymentSummary } from "@/hooks/usePayments";
import { amount, calendarDate, servicingPath, type ServicingDetail } from "@/lib/loanServicing";
import styles from "@/app/loans/servicing.module.css";

type Preview = {
  eligible: boolean; blockers: string[]; borrower_name: string; creditor_name: string; funder_type: string;
  external_creditor: boolean; contracts: {id:string; title:string; executed_on:string; sha256:string}[];
  authorities: {id:string; payee_name:string; settlement_destination_ref:string}[];
  installments: {sequence:number; due_date:string; amount_cents:number}[];
  schedule_sha256: string; plan_id: string | null; plan_status: string | null;
};

type Command = (path:string, action:string, entityId:string, body?:Record<string, unknown>, success?:string) => Promise<boolean>;

export function FiledAgreementAch({ loan, planId, refresh, onShowSchedule }: {
  loan:ServicingDetail; planId:string | null; refresh:()=>void; onShowSchedule:()=>void;
}) {
  const api = useAuthedApi();
  const staff = useCurrentUser();
  const base = servicingPath + "/" + encodeURIComponent(loan.id);
  const preview = useQuery({
    queryKey:["servicing-filed-ach", staff.authScope, loan.id],
    queryFn:({signal})=>api<Preview>(base + "/filed-ach-preview", {signal}),
    staleTime:0, retry:false,
  });
  const summary = usePaymentSummary(loan.profile_id, true, null, loan.id);
  const mutation = usePaymentCommand(loan.profile_id);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [addAuthority, setAddAuthority] = useState(false);
  const update = async () => {
    refresh();
    await Promise.all([preview.refetch(),summary.refetch()]);
  };
  const send: Command = async (path, action, entityId, body, success) => {
    setError(""); setMessage("");
    try {
      await mutation.mutateAsync({path,action,entityId,body});
      setMessage(success || "Changes saved.");
      await update();
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The change could not be saved.");
      await update();
      return false;
    }
  };
  if (preview.isPending || summary.isPending) return <Loading>Loading the loan agreement and payment schedule.</Loading>;
  if (!preview.data || !summary.data || preview.isError || summary.isError) return <Callout tone="warn">The agreement and payment schedule could not be verified. <Btn onClick={() => void update()}>Retry</Btn></Callout>;
  const data = preview.data, payments = summary.data;
  const plan = payments.private_plan as (NonNullable<typeof payments.private_plan> & {servicing_facility_id?:string;filed_contract_id?:string}) | null;
  const hasPlan = Boolean(data.plan_id || planId || plan);
  const matches = plan && plan.id === data.plan_id && plan.id === planId && plan.servicing_facility_id === loan.id && !!plan.filed_contract_id;
  const canManage = payments.permissions.can_manage_private_schedule;
  return <div className={styles.stack}>
    {error && <div role="alert"><Callout tone="bad">{error}</Callout></div>}
    {message && <div role="status"><Callout tone="ok">{message}</Callout></div>}
    {hasPlan ? matches ? <PrivateFundingSchedulePanel profileId={loan.profile_id} filedFacilityId={loan.id} summary={payments} busy={mutation.isPending} onCommand={send} /> :
      <Callout tone="warn">The saved agreement or schedule has changed. <ActionIcon icon="refresh" label="Refresh loan" onClick={() => void update()} /></Callout> :
      <Panel title="Review the filed agreement" sub="Prepare a fixed ACH schedule">
        <div className={styles.stack}>
          <dl className={styles.pairs}><dt>Borrower</dt><dd>{data.borrower_name || "-"}</dd><dt>Creditor</dt><dd>{data.creditor_name || "-"}</dd>
            <dt>Funding source</dt><dd>{data.funder_type?.replaceAll("_"," ") || "-"}</dd></dl>
          {data.blockers.length > 0 && <Callout tone="warn"><ul>{data.blockers.map(reason=><li key={reason}>{reason}</li>)}</ul></Callout>}
          {canManage && loan.bucket && <ExecutedContractPicker loanId={loan.id} onFiled={update} />}
          {data.external_creditor && payments.permissions.can_manage_servicing_authority && <div>
            <Btn onClick={()=>setAddAuthority(!addAuthority)}>{addAuthority ? "Hide authority setup" : "Add servicing authority"}</Btn>
            {addAuthority && <ServicingAuthorityEditor profileId={loan.profile_id} creditorName={data.creditor_name}
              busy={mutation.isPending} onCommand={send} onSaved={()=>setAddAuthority(false)} />}
          </div>}
          {data.contracts.length > 0 && <AgreementReview key={JSON.stringify([data.schedule_sha256,data.contracts,data.authorities,data.borrower_name,data.creditor_name,data.funder_type])}
            base={base} loanId={loan.id} data={data} canManage={canManage} busy={mutation.isPending} send={send} />}
        </div>
      </Panel>}
    <div><Btn onClick={onShowSchedule}>Open installment schedule</Btn></div>
  </div>;
}

function AgreementReview({base,loanId,data,canManage,busy,send}: {
  base:string;loanId:string;data:Preview;canManage:boolean;busy:boolean;send:Command;
}) {
  const [contractId,setContractId] = useState("");
  const [authorityId,setAuthorityId] = useState("");
  const [parties,setParties] = useState(false), [fixed,setFixed] = useState(false), [privateFunding,setPrivateFunding] = useState(false);
  const contract = data.contracts.find(row=>row.id === contractId);
  const authority = data.authorities.find(row=>row.id === authorityId);
  const ready = canManage && data.eligible && !data.blockers.length && !!contract?.sha256 && !!data.schedule_sha256 && data.installments.length > 0 &&
    (!data.external_creditor || !!authority) && parties && fixed && privateFunding;
  function resetChecks() {setParties(false); setFixed(false); setPrivateFunding(false);}
  async function prepare() {
    if (!ready || busy || !contract) return;
    await send(base + "/filed-ach-plan", "prepare-filed-ach",loanId,{
      contract_id:contract.id, expected_contract_sha256:contract.sha256, expected_schedule_sha256:data.schedule_sha256,
      borrower_name:data.borrower_name,creditor_name:data.creditor_name,funder_type:data.funder_type,
      servicing_authority_id:data.external_creditor ? authorityId : undefined,
      attest_parties:parties,attest_fixed_schedule:fixed,attest_private_funding:privateFunding,
    },"Draft created. The borrower can now authorize this schedule.");
  }
  return <div className={styles.stack}>
    <Field label="Filed executed agreement"><Select aria-label="Filed executed agreement" disabled={busy} value={contractId} onChange={e=>{setContractId(e.target.value);resetChecks();}}>
      <option value="">Choose the signed agreement</option>
      {data.contracts.map(row=><option key={row.id} value={row.id}>{row.title} · {calendarDate(row.executed_on)}</option>)}
    </Select></Field>
    {contract && <div><LoanDocument key={contract.id} path={base + "/filed-contracts/" + encodeURIComponent(contract.id) + "/document"} title={contract.title} /></div>}
    {data.external_creditor && <Field label="Collection authority"><Select aria-label="Collection authority" value={authorityId} disabled={busy} onChange={e=>{setAuthorityId(e.target.value);resetChecks();}}>
      <option value="">Choose the authority for this creditor</option>
      {data.authorities.map(row=><option key={row.id} value={row.id}>{row.payee_name} · {row.settlement_destination_ref}</option>)}
    </Select></Field>}
    {data.installments.length > 0 && <Table keyboardScroll caption="Fixed installments for borrower authorization" cols={[{label:"Installment"},{label:"Banking date"},{label:"Amount",align:"r"}]}>
      {data.installments.map(row=><Tr key={row.sequence}><Td>{row.sequence}</Td><Td>{calendarDate(row.due_date)}</Td><Td align="r">{amount(row.amount_cents)}</Td></Tr>)}
    </Table>}
    {canManage && contract && <fieldset className={styles.agreementChecks} disabled={busy}>
      <legend>Verify the signed agreement</legend>
      <label><input type="checkbox" checked={parties} onChange={e=>setParties(e.target.checked)} /> The signed PDF identifies the borrower and creditor shown above.</label>
      <label><input type="checkbox" checked={fixed} onChange={e=>setFixed(e.target.checked)} /> Every payment date and amount matches the signed agreement.</label>
      <label><input type="checkbox" checked={privateFunding} onChange={e=>setPrivateFunding(e.target.checked)} /> I verified that the agreement documents private funding for this loan.</label>
      <div><Btn variant="pri" disabled={!ready || busy} onClick={()=>void prepare()}>Create draft ACH schedule</Btn></div>
    </fieldset>}
  </div>;
}
