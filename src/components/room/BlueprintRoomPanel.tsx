"use client";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { api, apiBase } from "@/lib/api";
import { QCMark } from "@/components/QCMark";
import { RoomActions } from "@/components/room/RoomActions";
import { assertPdfUploadUnlocked } from "@/lib/documentUpload";
import { BankStatementFigures, type BankMonth } from "./BankStatementFigures";
import { BlueprintAccountantWorksheet, type AccountantWorksheet } from "./BlueprintAccountantWorksheet";
import styles from "./BlueprintRoomPanel.module.css";

type Scenario = { financing_amount: number | null; monthly_payment?: number | null };
type Program = { program_key: string; program_name: string; scenarios?: Scenario[]; missing_information?: string[] };
type Evidence = {bank_accounts?:{key:string;label:string;months_count:number}[];bank_account_selection_required?:boolean;selected_bank_account_key?:string;bank_conflicts?:string[];suggested_answers: Record<string,unknown>; sources: Record<string,{conflicting?:boolean;requires_confirmation?:boolean;file_id?:string}>; processing:boolean; files:{id:string;file_name:string;status:string}[]};
type Report = { headline: string; summary: string; facts: Record<string, unknown>; program_results: Program[]; actions: {key: string; label: string}[]; resources: {label: string; url: string}[]; accountant_guide: string[]; accountant_worksheet?: AccountantWorksheet };
type State = { snapshot_id: string; report: Report; pdf_status: string; progress: {revision: number; answers: Record<string, unknown>} };
const number = (value: string) => value.trim() === "" ? null : Number(value.replace(/[$,]/g, ""));
const money = (value: number) => new Intl.NumberFormat("en-US", {style:"currency", currency:"USD", maximumFractionDigits:0}).format(value);

export function BlueprintRoomPanel({token, passcode, recipient, locale = "en"}: {token:string; passcode:string; recipient:string; locale?:string}) {
  const es = locale === "es";
  const t = (en:string, spanish:string) => es ? spanish : en;
  const [invitations,setInvitations] = useState<{delivery_id:string;recipient_name:string;recipient_email:string;status:string}[]>([]);
  const [activity,setActivity] = useState<{id:string;title:string;created_at:string}[]>([]);
  const [evidence,setEvidence] = useState<Evidence|null>(null);
  const [data,setData] = useState<State|null>(null);
  const [view,setView] = useState<"blueprint"|"numbers"|"banking"|"share">("blueprint");
  const [status,setStatus] = useState("");
  const [busy,setBusy] = useState(false);
  const [values,setValues] = useState<Record<string,string>>({});
  const [accountant,setAccountant] = useState({name:"",email:"",authorized:false});
  const [saveBlocked,setSaveBlocked] = useState(false);
  const [unsavedCount,setUnsavedCount] = useState(0);
  const revision = useRef(1);
  const shareKey = useRef("");
  const refreshGeneration = useRef(0);
  const saveQueue = useRef<Promise<unknown>>(Promise.resolve());
  const blockedSave = useRef(false);
  const pendingAnswers = useRef<Record<string,unknown>>({});
  const payload = useCallback(() => ({room_token:token,passcode}),[token,passcode]);
  const refresh = useCallback(async () => {
    const generation=++refreshGeneration.current;
    const result=await api<State>("/public/resources/blueprint/room/report", {method:"POST",body:JSON.stringify(payload())});
    if(generation===refreshGeneration.current && result.progress.revision>=revision.current){
      setData(result); revision.current=result.progress.revision;
    }
    return result;
  },[payload]);
  useEffect(()=>{shareKey.current="";},[data?.snapshot_id]);
  function saveAnswers(answers:Record<string,unknown>){
    pendingAnswers.current={...pendingAnswers.current,...answers};setUnsavedCount(Object.keys(pendingAnswers.current).length);
    const run=async()=>{
      if(blockedSave.current)throw new Error("Refresh the saved version before retrying changes.");
      try{
        const result=await api<{revision:number}>("/public/resources/blueprint/room/save",{method:"POST",body:JSON.stringify({...payload(),expected_revision:revision.current,answers})});
        revision.current=Math.max(revision.current,result.revision);
        for(const [key,value] of Object.entries(answers))if(JSON.stringify(pendingAnswers.current[key])===JSON.stringify(value))delete pendingAnswers.current[key];
        setUnsavedCount(Object.keys(pendingAnswers.current).length);
      }catch(error){blockedSave.current=true;setSaveBlocked(true);throw error;}
      // A report-generation failure does not undo a successfully acknowledged save.
      await refresh().catch(()=>null);
    };
    const result=saveQueue.current.then(run);saveQueue.current=result.catch(()=>{});return result;
  }
  async function retrySaving(){
    setBusy(true);
    try{await saveQueue.current;await refresh();blockedSave.current=false;setSaveBlocked(false);await saveAnswers({...pendingAnswers.current});setStatus(t("Saved","Guardado"));}
    catch{setStatus(t("The changes are still pending. Check your connection and retry.","Los cambios siguen pendientes. Revise su conexión y reintente."));}
    finally{setBusy(false);}
  }
  async function refreshShares(){const result=await api<{shares:typeof invitations}>("/public/resources/blueprint/room/shares",{method:"POST",body:JSON.stringify(payload())});setInvitations(result.shares);}
  useEffect(()=>{if(view==="share")void refreshShares().catch(()=>{});},[view]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(()=>{void api<{events:typeof activity}>(`/application-profiles/public/room/${encodeURIComponent(token)}/timeline`,{method:"POST",body:JSON.stringify({passcode})}).then(result=>setActivity(result.events||[])).catch(()=>{});},[token,passcode]);
  async function requestReferral(){setBusy(true);try{await api("/public/resources/blueprint/room/referral",{method:"POST",body:JSON.stringify(payload())});setStatus(t("Your team received the introduction request. No financial files have been shared.","Su equipo recibió la solicitud. No se compartieron documentos financieros."));}catch{setStatus(t("Please retry your request.","Reintente su solicitud."));}finally{setBusy(false);}}
  async function revokeInvitation(delivery_id:string){try{await api("/public/resources/blueprint/room/share/revoke",{method:"POST",body:JSON.stringify({...payload(),delivery_id})});await refreshShares();setStatus(t("Access revoked.","Acceso revocado."));}catch{setStatus(t("Could not revoke access. Try again.","No se pudo revocar el acceso. Reintente."));}}
  async function retryPdf(){try{await api("/public/resources/blueprint/room/retry-pdf",{method:"POST",body:JSON.stringify({...payload(),snapshot_id:data?.snapshot_id})});await refresh();}catch{setStatus(t("Please retry PDF preparation.","Reintente la preparación del PDF."));}}
  const refreshEvidence = useCallback(async () => {
    const result = await api<Evidence>("/public/resources/blueprint/room/evidence", {method:"POST",body:JSON.stringify(payload())});
    setEvidence(result); return result;
  }, [payload]);
  useEffect(()=>{const tab=new URLSearchParams(window.location.search).get("tab");if(tab==="banking")setView("banking");void refreshEvidence().catch(()=>{});},[refreshEvidence]);
  useEffect(()=>{if(!evidence?.processing)return;const timer=window.setTimeout(()=>void refreshEvidence().catch(()=>{}),5000);return()=>window.clearTimeout(timer);},[evidence,refreshEvidence]);
  async function acceptEvidence(){
    if(!evidence)return;
    const answers=Object.fromEntries(Object.entries(evidence.suggested_answers).filter(([key])=>!evidence.sources[key]?.conflicting));
    setBusy(true);
    try{await saveAnswers({...answers,confirmed_sources:evidence.sources});setValues(current=>({...current,...Object.fromEntries(Object.entries(answers).map(([key,value])=>[key,value==null?"":String(value)]))}));setStatus(t("Confirmed figures saved. Your blueprint will update.","Cifras confirmadas y guardadas. Su plan se actualizará."));}catch{setStatus(t("The figures were not saved. Refresh before retrying.","No se guardaron las cifras. Actualice antes de reintentar."));}finally{setBusy(false);}
  }
  useEffect(()=>{let active=true; refresh().then(result=>{if(active)setValues(Object.fromEntries(Object.entries(result.report.facts).map(([key,value])=>[key,value==null?"":String(value)])));}).catch(()=>{if(active)setStatus(t("Your blueprint could not load. Please try again.","No se pudo cargar su plan. Intente nuevamente."));}); return()=>{active=false};},[refresh,es]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(()=>{if(!data || !["queued","running"].includes(data.pdf_status))return;const timer=window.setTimeout(()=>{void refresh().catch(()=>{});},5000);return()=>window.clearTimeout(timer);},[data,refresh]);
  async function saveField(key:string,value:unknown){
    setStatus(t("Saving...","Guardando..."));
    try{await saveAnswers({[key]:value});setStatus(t("Saved","Guardado"));}catch{setStatus(t("This change was not saved. Refresh before retrying so newer answers stay safe.","No se guardo este cambio. Actualice antes de reintentar para conservar las respuestas más recientes."));}
  }
  async function upload(file:File){
    setBusy(true);setStatus(t("Uploading privately...","Cargando de forma privada..."));
    try{await assertPdfUploadUnlocked(file);const init=await api<{upload_url:string;required_headers:Record<string,string>;file_id:string}>(`/buckets/request/${encodeURIComponent(token)}/upload-init`,{method:"POST",body:JSON.stringify({passcode,file_name:file.name,content_type:file.type||"application/pdf",size_bytes:file.size,uploader_name:recipient,idempotency_key:crypto.randomUUID()})});const put=await fetch(init.upload_url,{method:"PUT",headers:init.required_headers,body:file});if(!put.ok)throw new Error("Upload failed");await api(`/buckets/request/${encodeURIComponent(token)}/complete`,{method:"POST",body:JSON.stringify({file_id:init.file_id})});setStatus(t("Received. AI analysis will continue in the background.","Recibido. El análisis de IA continuara en segundo plano."));await refresh();await refreshEvidence();}catch(error){setStatus(error instanceof Error?error.message:t("Please retry your upload.","Reintente la carga."));}finally{setBusy(false);}
  }
  async function download(){setBusy(true);try{const result=await api<{url?:string}>("/public/resources/blueprint/room/pdf",{method:"POST",body:JSON.stringify({...payload(),snapshot_id:data?.snapshot_id})});if(result.url)window.open(result.url,"_blank","noopener,noreferrer");else setStatus(t("Your PDF is being prepared. It will appear here shortly.","Su PDF se esta preparando. Aparecera aqui en breve."));}catch{setStatus(t("The download is temporarily unavailable.","La descarga no esta disponible temporalmente."));}finally{setBusy(false);}}
  async function share(event:FormEvent){event.preventDefault();setBusy(true);try{if(!shareKey.current)shareKey.current=crypto.randomUUID();await api("/public/resources/blueprint/room/share",{method:"POST",body:JSON.stringify({...payload(),snapshot_id:data?.snapshot_id,accountant_name:accountant.name,accountant_email:accountant.email,share_authorized:true,idempotency_key:shareKey.current})});await refreshShares();setStatus(t("Your accountant's secure PDF invitation is queued.","La invitación segura al PDF para su contador esta en cola."));}catch(error){setStatus(error instanceof Error?error.message:t("Please retry sharing.","Reintente compartir."));}finally{setBusy(false);}}
  const savedReturnForm = values.tax_form ?? "";
  const normalizedReturnForm = savedReturnForm.toLowerCase().replace(/[ -]+/g, "");
  const selectedReturnForm = normalizedReturnForm === "schedulec" ? "schedule_c" : normalizedReturnForm;
  const firstAction=data?.report.actions.find(action=>action.key!=="accountant");
  const reportCurrent=Boolean(data&&data.progress.revision===revision.current&&!unsavedCount);
  return <main className={styles.page}><div className={styles.shell}><header className={styles.header}><QCMark size={32}/><div><span className={styles.eyebrow}>{t("YOUR PRIVATE BLUEPRINT","SU PLAN PRIVADO")}</span><h1>{t("Your next move,","Su próximo paso,")} {recipient.split(" ")[0]}.</h1></div><span className={styles.badge}>{t("Screening","Evaluación inicial")}</span></header>
    <nav className={styles.nav} aria-label={t("Blueprint sections","Secciones del plan")}>{([['blueprint',t('Your blueprint','Su plan')],['numbers',t('Your numbers','Sus cifras')],['banking',t('Banking','Banca')],['share',t('Share PDF','Compartir PDF')]] as const).map(([key,label])=><button key={key} aria-current={view===key?'page':undefined} onClick={()=>{setView(key);setStatus("")}}>{label}</button>)}</nav>
    {!data?<section className={styles.card}><p>{status||t("Bringing your saved blueprint together...","Reuniendo su plan guardado...")}</p><button onClick={()=>void refresh()}>{t("Try again","Reintentar")}</button></section>:<>
    {view==='blueprint'&&<><section className={styles.card}><span className={styles.eyebrow}>{t("YOUR NEXT ACTION","SU PROXIMA ACCION")}</span><h2>{firstAction?.label||t("Review your plan with your accountant.","Revise su plan con su contador.")}</h2><p>{data.report.summary}</p><div className={styles.actions}><button className={styles.primary} onClick={()=>setView(firstAction?.key === "bank" ? "banking" : firstAction ? "numbers" : "share")}>{t("Continue my blueprint","Continuar mi plan")}</button><button disabled={busy||!reportCurrent||data.pdf_status!=='ready'} onClick={()=>void download()}>{data.pdf_status==='ready'?t("Download my PDF","Descargar mi PDF"):t("Preparing your PDF...","Preparando su PDF...")}</button></div></section>
    <section className={styles.card}><h2>{t("What your numbers could support","Lo que sus cifras podrian respaldar")}</h2>{!data.report.program_results.length&&<p>{t("Your range is pending program configuration and sufficient financial information. Your saved answers and next actions are ready.","Su rango esta pendiente de configuración y datos suficientes. Sus respuestas y proximos pasos estan guardados.")}</p>}{data.report.program_results.map(program=>{const amounts=(program.scenarios||[]).flatMap(row=>typeof row.financing_amount==='number'?[row.financing_amount]:[]);return <div className={styles.program} key={program.program_key}><strong>{program.program_name}</strong><span>{amounts.length?(Math.min(...amounts) === Math.max(...amounts) ? money(amounts[0]) : `${money(Math.min(...amounts))} - ${money(Math.max(...amounts))}`):t("Range pending","Rango pendiente")}</span></div>})}<small>{t("Conditional planning scenarios. Lender review and supporting evidence remain required.","Escenarios condicionales. Se requieren revisión del prestamista y evidencia.")}</small></section>
    {data.report.accountant_worksheet && <BlueprintAccountantWorksheet worksheet={data.report.accountant_worksheet} locale={es ? "es" : "en"} />}
    {data.pdf_status==='failed'&&<button onClick={()=>void retryPdf()}>{t("Retry PDF preparation","Reintentar la preparación del PDF")}</button>}<details className={styles.card}><summary>{t("Blueprint activity","Actividad del plan")}</summary>{activity.length?activity.map(event=><p key={event.id}>{event.title} <small>{new Date(event.created_at).toLocaleString(locale)}</small></p>):<p>{t("Your saved work and completed tasks will appear here.","Su trabajo guardado y tareas completadas aparecerán aquí.")}</p>}</details><details className={styles.card}><summary>{t("Tasks, resources and accountant questions","Tareas, recursos y preguntas para el contador")}</summary><ul>{data.report.actions.map(action=><li key={action.key}>{action.label}</li>)}</ul>{data.report.resources.map(resource=><p key={resource.url}><a href={resource.url} target="_blank" rel="noopener noreferrer">{resource.label}</a></p>)}{data.report.accountant_guide.map(item=><p key={item}>{item}</p>)}</details></>}
    {view==='numbers'&&<section className={styles.card}>
      <h2>{t("Add your business records", "Agregue los registros de su negocio")}</h2>
      <p>{t("Your latest filed return and recent bank activity give your accountant two views of the business. Review the figures we extract before they go into your playbook.", "Su última declaración presentada y la actividad bancaria reciente le dan a su contador dos perspectivas del negocio. Revise las cifras extraídas antes de incluirlas en su plan.")}</p>
      <p>{t("Your records stay in this private room. The accountant invitation gives access only to the personalized PDF you choose to share.", "Sus registros permanecen en esta sala privada. La invitación al contador solo da acceso al PDF personalizado que usted elija compartir.")}</p>
      <div className={styles.recordActions}>
        <label className={styles.upload}>
          {busy ? t("Working…", "Procesando…") : t("Upload the latest filed return or bank statements", "Cargar la última declaración presentada o estados bancarios")}
          <input type="file" accept="application/pdf,image/jpeg,image/png" disabled={busy} onChange={event => {
            const file = event.target.files?.[0];
            if (file) void upload(file);
            event.target.value = "";
          }} />
        </label>
        <button type="button" onClick={() => setView("banking")}>
          {t("Connect business banking with Plaid", "Conectar la banca comercial con Plaid")}
        </button>
      </div>
      {(evidence?.bank_account_selection_required||(evidence?.bank_accounts?.length||0)>1)&&<label className={styles.field}>{t("Which is your primary operating account?","Cuál es su cuenta operativa principal?")}<select value={String(data.report.facts.bank_account_key||evidence?.selected_bank_account_key||"")} onChange={event=>{const account=event.target.value;void saveAnswers({bank_months:null,bank_account_key:account}).then(()=>refreshEvidence()).catch(()=>setStatus(t("Account change was not saved. Please retry.","No se guardó el cambio de cuenta. Reintente.")))}}><option value="" disabled>{t("Choose an account","Seleccione una cuenta")}</option>{evidence?.bank_accounts?.map(account=><option key={account.key} value={account.key}>{account.label} · {account.months_count} {t("months","meses")}</option>)}</select></label>}{evidence?.processing&&<p role="status">{t("AI is reading your source documents. You can continue while it works.","La IA está leyendo sus documentos. Puede continuar mientras trabaja.")}</p>}{evidence&&Object.keys(evidence.suggested_answers).length>0&&<details><summary>{t("Review the figures AI found","Revise las cifras que encontró la IA")}</summary><dl>{Object.entries(evidence.suggested_answers).map(([key,value])=><div key={key}><dt>{{annual_revenue:t("Annual revenue","Ingresos anuales"),tax_income:t("Reported business income","Ganancia declarada"),tax_year:t("Tax year","Año fiscal"),tax_form:t("Return form","Formulario fiscal"),interest:t("Interest","Intereses"),depreciation:t("Depreciation","Depreciación"),amortization:t("Amortization","Amortización"),bank_months:t("Bank statement summary","Resumen bancario"),bank_statement_months:t("Statement months","Meses de estados"),nsf_or_overdraft_count:t("NSF / overdraft events","Eventos NSF / sobregiro")}[key]||t("Source figure","Cifra de origen")}</dt><dd>{Array.isArray(value)?<BankStatementFigures readOnly locale={es?"es":"en"} value={value as BankMonth[]}/>:String(value??t("Unknown","Desconocido"))}{evidence.sources[key]?.conflicting?" - "+t("Sources conflict; confirm manually","Fuentes en conflicto; confirme manualmente"):""}</dd></div>)}</dl><button disabled={busy} onClick={()=>void acceptEvidence()}>{t("Confirm these figures","Confirmar estas cifras")}</button></details>}<BankStatementFigures key={String(data.report.facts.bank_account_key||"manual")} locale={es?"es":"en"} value={Array.isArray(data.report.facts.bank_months)?data.report.facts.bank_months as BankMonth[]:[]} onChange={rows=>void saveField("bank_months",rows)}/><details><summary>{t("Enter or correct figures manually","Ingresar o corregir cifras manualmente")}</summary>
      <div className={styles.returnFields}>
        <label className={styles.field}>{t("Business return form", "Formulario de la declaración empresarial")}
          <select value={selectedReturnForm} onChange={event => {
            const form = event.target.value;
            setValues(current => ({ ...current, tax_form: form }));
            void saveField("tax_form", form || null);
          }}>
            <option value="">{t("Unknown", "No confirmado")}</option>
            <option value="1120s">1120-S</option>
            <option value="1065">1065</option>
            <option value="1120">1120</option>
            <option value="schedule_c">{t("Schedule C", "Anexo C")}</option>
            {selectedReturnForm && !["1120s", "1065", "1120", "schedule_c"].includes(selectedReturnForm) && (
              <option value={selectedReturnForm} disabled>{t("Other saved return form", "Otro formulario guardado")}</option>
            )}
          </select>
        </label>
        {[
          { key: "tax_year", label: t("Filed tax year", "Año fiscal presentado"), min: 1900, max: new Date().getFullYear() },
          { key: "period_months", label: t("Months covered by the return", "Meses que cubre la declaración"), min: 1, max: 12 },
        ].map(({ key, label, min, max }) => (
          <label className={styles.field} key={key}>{label}
            <input type="number" min={min} max={max} step={1} value={values[key] ?? ""}
              onChange={event => setValues(current => ({ ...current, [key]: event.target.value }))}
              onBlur={event => {
                if (event.target.validity.valid) void saveField(key, number(event.target.value));
                else setStatus(t("Check the return year or period before saving.", "Revise el año o período de la declaración antes de guardar."));
              }} />
          </label>
        ))}
      </div>
      {[["annual_revenue",t("Annual business revenue","Ingresos anuales")],["tax_income",t("Reported business profit or loss","Ganancia o perdida declarada")],['current_monthly_debt_payments',t('Current monthly business debt payments','Pagos mensuales actuales de deuda comercial')],['total_business_debt_balance',t('Total existing business debt balance','Saldo total de deuda comercial vigente')],['requested_amount',t('2027 borrowing goal','Objetivo de financiamiento 2027')],['planned_tax_income',t('Next-return earnings target (hypothetical)','Objetivo de ganancias futuras (hipotético)')]].map(([key,label])=><label className={styles.field} key={key}>{label}<input aria-label={label} inputMode="decimal" value={values[key]??''} onChange={event=>setValues({...values,[key]:event.target.value})} onBlur={()=>{const value=number(values[key]??'');if(value===null||Number.isFinite(value))void saveField(key,value)}} placeholder={t("Unknown","No se")}/>{["current_monthly_debt_payments","total_business_debt_balance"].includes(key)&&<small>{t("Enter 0 only when you confirmed there are no applicable payments or balances. Otherwise leave unknown blank.","Ingrese 0 solo si confirmó que no hay pagos o saldos aplicables. Si no sabe, deje en blanco.")}</small>}</label>)}</details>{[['has_term_loans',t('Do you currently have any term loans?','Tiene prestamos a plazo vigentes?')],['more_than_two_mcas',t('Do you have more than two active MCAs?','Tiene más de dos MCA activos?')]].map(([key,label])=><fieldset className={styles.choice} key={key}><legend>{label}</legend>{[[true,t('Yes','Si')],[false,t('No','No')],[null,t('Not sure','No se')]].map(([value,text])=><button key={String(value)} aria-pressed={data.report.facts[key]===value} onClick={()=>void saveField(key,value)}>{text}</button>)}</fieldset>)}<button onClick={()=>setView('blueprint')}>{t("I'll finish this later","Terminare despues")}</button></section>}
    {view==='banking'&&<section className={styles.card}><h2>{t("Connect your business banking","Conecte su banca comercial")}</h2><p>{t("Give read-only access to business bank activity with Plaid. You can also upload statements and your latest filed business return under Your numbers.", "Autorice el acceso de solo lectura a la actividad bancaria de su negocio con Plaid. También puede cargar estados bancarios y su última declaración empresarial presentada en Sus cifras.")}</p><RoomActions token={token} passcode={passcode} roomKind="application" view="banking" onChanged={()=>{void refresh();void refreshEvidence();}}/><button onClick={()=>setView('numbers')}>{t("Go to financial records", "Ir a los registros financieros")}</button></section>}
    {view==='share'&&<section className={styles.card}><h2>{t("Bring your accountant into the conversation.","Incluya a su contador en la conversacion.")}</h2><p>{t("They receive view/download access to this PDF only. Your tax returns and bank records stay private.","Recibira acceso de lectura y descarga a este PDF. Sus declaraciones y registros bancarios permanecen privados.")}</p><form onSubmit={event=>void share(event)}><label className={styles.field}>{t("Accountant name","Nombre del contador")}<input required value={accountant.name} onChange={event=>{shareKey.current='';setAccountant({...accountant,name:event.target.value})}}/></label><label className={styles.field}>{t("Accountant email","Correo del contador")}<input required type="email" value={accountant.email} onChange={event=>{shareKey.current='';setAccountant({...accountant,email:event.target.value})}}/></label><label className={styles.permission}><input type="checkbox" required checked={accountant.authorized} onChange={event=>setAccountant({...accountant,authorized:event.target.checked})}/>{t("I authorize sharing this blueprint PDF with this accountant.","Autorizo compartir este PDF con este contador.")}</label><button className={styles.primary} disabled={busy||!reportCurrent||!accountant.authorized||data.pdf_status!=='ready'}>{t("Send secure PDF invitation","Enviar invitación segura al PDF")}</button></form><button disabled={busy} onClick={()=>void requestReferral()}>{t("Request an accountant introduction","Solicitar una presentación a un contador")}</button>{invitations.length>0&&<details><summary>{t("Manage PDF invitations","Administrar invitaciones al PDF")}</summary>{invitations.map(item=><div key={item.delivery_id}><p>{item.recipient_name} · {item.status}</p>{item.status!=="revoked"&&<button onClick={()=>void revokeInvitation(item.delivery_id)}>{t("Revoke access","Revocar acceso")}</button>}</div>)}</details>}</section>}
    </>}{status&&data&&<p role="status" className={styles.status}>{status}</p>}{saveBlocked&&<div className={styles.card}><p>{t("Some edits are waiting to be saved. Review your figures, then refresh the saved version and retry these edits.","Hay cambios pendientes de guardar. Revise sus cifras; después actualice la versión guardada y reintente estos cambios.")}</p><button disabled={busy} onClick={()=>void retrySaving()}>{t("Refresh and retry saving","Actualizar y reintentar guardar")}</button></div>}{data&&!reportCurrent&&!unsavedCount&&!saveBlocked&&<button onClick={()=>void refresh().catch(()=>setStatus(t("Your figures are saved; the blueprint update is still pending.","Sus cifras están guardadas; la actualización del plan sigue pendiente.")))}>{t("Refresh blueprint","Actualizar el plan")}</button>}<footer>{unsavedCount?t("Some changes are waiting to be saved.","Hay cambios pendientes de guardar."):t("Autosaved. Your six-digit PIN protects this room.","Guardado automatico. Su PIN de seis digitos protege esta sala.")}</footer></div></main>;
}
