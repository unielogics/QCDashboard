"use client";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { api } from "@/lib/api";
import { QCMark } from "@/components/QCMark";
import { RoomActions } from "@/components/room/RoomActions";
import { assertPdfUploadUnlocked } from "@/lib/documentUpload";
import { BlueprintForecastReview } from "./BlueprintForecastReview";
import { BlueprintBankEvidence } from "./BlueprintBankEvidence";
import { BlueprintAccountantWorksheet, type AccountantWorksheet } from "./BlueprintAccountantWorksheet";
import styles from "./BlueprintRoomPanel.module.css";

type Evidence = {bank_accounts?:{key:string;label:string;months_count:number}[];bank_account_selection_required?:boolean;selected_bank_account_key?:string;bank_conflicts?:unknown[];suggested_answers: Record<string,unknown>; sources: Record<string,{conflicting?:boolean;requires_confirmation?:boolean;file_id?:string}>; processing:boolean; files:{id:string;file_name:string;status:string}[]};
type Report = { headline: string; summary: string; facts: Record<string, unknown>; actions: {key: string; label: string}[]; resources: {label: string; url: string}[]; accountant_guide: string[]; accountant_worksheet?: AccountantWorksheet };
type State = { mobile?: boolean; snapshot_id: string; report: Report; pdf_status: string; progress: {revision: number; answers: Record<string, unknown>} };
const number = (value: string) => value.trim() === "" ? null : Number(value.replace(/[$,]/g, ""));
type RequestedDocument = {id:string;name:string;requirement_key?:string|null;status:string};
const TAX_KEYS = ["annual_revenue", "tax_income", "interest", "depreciation", "amortization", "tax_year", "tax_form", "period_months"] as const;

export function BlueprintRoomPanel({token, passcode, recipient, locale = "en", requestedDocuments = []}: {token:string; passcode:string; recipient:string; locale?:string; requestedDocuments?:RequestedDocument[]}) {
  const es = locale === "es";
  const t = (en:string, spanish:string) => es ? spanish : en;
  const [invitations,setInvitations] = useState<{delivery_id:string;recipient_name:string;recipient_email:string;status:string}[]>([]);
  const [activity,setActivity] = useState<{id:string;title:string;created_at:string}[]>([]);
  const [evidence,setEvidence] = useState<Evidence|null>(null);
  const [data,setData] = useState<State|null>(null);
  const [view,setView] = useState<"blueprint"|"tax"|"banking"|"forecast"|"share">("blueprint");
  const [bankMethod,setBankMethod] = useState<"choose"|"connect"|"statements">("choose");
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
  useEffect(()=>{const tab=new URLSearchParams(window.location.search).get("tab");if(tab==="banking"){setView("banking");setBankMethod("connect");}void refreshEvidence().catch(()=>{});},[refreshEvidence]);
  useEffect(()=>{if(!evidence?.processing)return;const timer=window.setTimeout(()=>void refreshEvidence().catch(()=>{}),5000);return()=>window.clearTimeout(timer);},[evidence,refreshEvidence]);
  async function confirmTaxEvidence(){
    if(!evidence || !data)return;
    // Source review fills gaps only. Saved figures and unsaved manual edits stay in place.
    const entries=TAX_KEYS.filter(key=>!evidence.sources[key]?.conflicting && evidence.suggested_answers[key]!=null
      && (data.report.facts[key]==null || data.report.facts[key]==="")
      && !(values[key]??"").trim() && !(key in pendingAnswers.current))
      .map(key=>[key,evidence.suggested_answers[key]] as const);
    if(!entries.length)return;
    const sources=Object.fromEntries(entries.map(([key])=>[key,evidence.sources[key]]));
    setBusy(true);
    try{await saveAnswers({...Object.fromEntries(entries),confirmed_sources:{...(data.report.facts.confirmed_sources as Record<string,unknown>||{}),...sources}});
      setValues(current=>({...current,...Object.fromEntries(entries.map(([key,value])=>[key,String(value)]))}));
      setStatus(t("Missing tax figures confirmed. Your saved figures were kept.","Cifras fiscales faltantes confirmadas. Se conservaron sus cifras guardadas."));
    }catch{setStatus(t("The figures were not saved. Refresh before retrying.","No se guardaron las cifras. Actualice antes de reintentar."));}finally{setBusy(false);}
  }
  async function confirmBankEvidence(){
    if(!evidence || !data || !Array.isArray(evidence.suggested_answers.bank_months) || evidence.sources.bank_months?.conflicting)return;
    const bankKeys=["bank_months","bank_statement_months","nsf_or_overdraft_count"];
    const entries=bankKeys.filter(key=>key in evidence.suggested_answers && !evidence.sources[key]?.conflicting).map(key=>[key,evidence.suggested_answers[key]] as const);
    const account=evidence.selected_bank_account_key || data.report.facts.bank_account_key;
    const sources=Object.fromEntries(entries.map(([key])=>[key,evidence.sources[key]]));
    setBusy(true);
    try{await saveAnswers({...Object.fromEntries(entries),...(account?{bank_account_key:account}:{}),confirmed_sources:{...(data.report.facts.confirmed_sources as Record<string,unknown>||{}),...sources}});
      setStatus(t("Extracted bank figures confirmed.","Cifras bancarias extraídas confirmadas."));
    }catch{setStatus(t("The bank figures were not saved. Refresh and review the latest source before retrying.","No se guardaron las cifras bancarias. Actualice y revise la fuente más reciente antes de reintentar."));}finally{setBusy(false);}
  }
  useEffect(()=>{let active=true; refresh().then(result=>{if(active)setValues(Object.fromEntries(Object.entries(result.report.facts).map(([key,value])=>[key,value==null?"":String(value)])));}).catch(()=>{if(active)setStatus(t("Your blueprint could not load. Please try again.","No se pudo cargar su plan. Intente nuevamente."));}); return()=>{active=false};},[refresh,es]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(()=>{if(!data || !["queued","running"].includes(data.pdf_status))return;const timer=window.setTimeout(()=>{void refresh().catch(()=>{});},5000);return()=>window.clearTimeout(timer);},[data,refresh]);
  async function saveField(key:string,value:unknown){
    setStatus(t("Saving...","Guardando..."));
    try{await saveAnswers({[key]:value});setStatus(t("Saved","Guardado"));}catch{setStatus(t("This change was not saved. Refresh before retrying so newer answers stay safe.","No se guardo este cambio. Actualice antes de reintentar para conservar las respuestas más recientes."));}
  }
  async function upload(file:File, kind:"tax"|"bank"){
    setBusy(true);setStatus(t("Uploading privately...","Cargando de forma privada..."));
    try{const key=kind==="tax"?"business_tax_return":"bank_statements";
      const target=requestedDocuments.find(doc=>doc.requirement_key===key && !["closed","not_applicable"].includes(doc.status));
      if(!target)throw new Error(t("The document request is unavailable. Refresh the room before uploading.","La solicitud del documento no está disponible. Actualice la sala antes de cargar."));
      await assertPdfUploadUnlocked(file);const init=await api<{upload_url:string;required_headers:Record<string,string>;file_id:string}>(`/buckets/request/${encodeURIComponent(token)}/upload-init`,{method:"POST",body:JSON.stringify({passcode,requested_document_id:target.id,file_name:file.name,content_type:file.type||"application/pdf",size_bytes:file.size,uploader_name:recipient,idempotency_key:crypto.randomUUID()})});const put=await fetch(init.upload_url,{method:"PUT",headers:init.required_headers,body:file});if(!put.ok)throw new Error("Upload failed");await api(`/buckets/request/${encodeURIComponent(token)}/complete`,{method:"POST",body:JSON.stringify({file_id:init.file_id})});setStatus(t("Received. AI analysis will continue in the background.","Recibido. El análisis de IA continuara en segundo plano."));await refresh();await refreshEvidence();}catch(error){setStatus(error instanceof Error?error.message:t("Please retry your upload.","Reintente la carga."));}finally{setBusy(false);}
  }
  async function uploadPhotos(files: File[]){
    if(!files.length)return;
    setBusy(true);setStatus(t("Uploading return photos…","Cargando fotos de la declaración…"));
    try{
      if(files.length>20 || files.some(file=>!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>12*1024*1024)){
        throw new Error(t("Choose up to 20 JPG, PNG, or WebP files, up to 12 MB each.","Elija hasta 20 imágenes JPG, PNG o WebP de hasta 12 MB cada una."));
      }
      const ids=[];
      for(const file of files){
        const init=await api<{upload_url:string;required_headers:Record<string,string>;file_id:string}>("/public/resources/blueprint/room/photo-init",
          {method:"POST",body:JSON.stringify({...payload(),file_name:file.name,content_type:file.type,size_bytes:file.size,idempotency_key:crypto.randomUUID()})});
        const put=await fetch(init.upload_url,{method:"PUT",headers:init.required_headers,body:file});
        if(!put.ok)throw new Error(t("A photo did not upload. Try again.","Una foto no se cargó. Inténtelo de nuevo."));
        await api("/public/resources/blueprint/room/photo-complete",{method:"POST",body:JSON.stringify({...payload(),file_id:init.file_id})});
        ids.push(init.file_id);
      }
      await api("/public/resources/blueprint/room/tax-packet",{method:"POST",body:JSON.stringify({...payload(),file_ids:ids})});
      setStatus(t("Return received. We’re reading the pages.","Declaración recibida. Estamos leyendo las páginas."));
      await refresh();await refreshEvidence();
    }catch(error){setStatus(error instanceof Error?error.message:t("Try uploading again.","Intente cargar de nuevo."));}
    finally{setBusy(false);}
  }
  async function download(){setBusy(true);try{const result=await api<{url?:string}>("/public/resources/blueprint/room/pdf",{method:"POST",body:JSON.stringify({...payload(),snapshot_id:data?.snapshot_id})});if(result.url)window.open(result.url,"_blank","noopener,noreferrer");else setStatus(t("Your PDF is being prepared. It will appear here shortly.","Su PDF se esta preparando. Aparecera aqui en breve."));}catch{setStatus(t("The download is temporarily unavailable.","La descarga no esta disponible temporalmente."));}finally{setBusy(false);}}
  async function share(event:FormEvent){event.preventDefault();setBusy(true);try{if(!shareKey.current)shareKey.current=crypto.randomUUID();await api("/public/resources/blueprint/room/share",{method:"POST",body:JSON.stringify({...payload(),snapshot_id:data?.snapshot_id,accountant_name:accountant.name,accountant_email:accountant.email,share_authorized:true,idempotency_key:shareKey.current})});await refreshShares();setStatus(t("Your accountant's secure PDF invitation is queued.","La invitación segura al PDF para su contador esta en cola."));}catch(error){setStatus(error instanceof Error?error.message:t("Please retry sharing.","Reintente compartir."));}finally{setBusy(false);}}
  const savedReturnForm = values.tax_form ?? "";
  const normalizedReturnForm = savedReturnForm.toLowerCase().replace(/[ -]+/g, "");
  const selectedReturnForm = normalizedReturnForm === "schedulec" ? "schedule_c" : normalizedReturnForm;
  const firstAction=data?.report.actions.find(action=>action.key!=="accountant");
  const reportCurrent=Boolean(data&&data.progress.revision===revision.current&&!unsavedCount);
  const taxLabels:Record<string,string>={annual_revenue:t("Annual business revenue","Ingresos anuales del negocio"),tax_income:t("Reported business profit or loss","Ganancia o pérdida declarada"),tax_year:t("Filed tax year","Año fiscal presentado"),tax_form:t("Business return form","Formulario de la declaración empresarial"),period_months:t("Months covered by the return","Meses que cubre la declaración"),interest:t("Interest","Intereses"),depreciation:t("Depreciation","Depreciación"),amortization:t("Amortization","Amortización")};
  const taxSuggestions=TAX_KEYS.filter(key=>evidence?.suggested_answers[key]!=null);
  const missingTaxSuggestions=taxSuggestions.filter(key=>!evidence?.sources[key]?.conflicting && (data?.report.facts[key]==null || data.report.facts[key]==="") && !(values[key]??"").trim() && !(key in pendingAnswers.current));
  const bankRows=Array.isArray(evidence?.suggested_answers.bank_months)?evidence.suggested_answers.bank_months:[];
  const displayValue=(value:unknown)=>value==null?t("Unknown","No confirmado"):String(value);
  const processing=evidence?.processing?<p role="status">{t("AI is reading your source documents. You can continue while it works.","La IA está leyendo sus documentos. Puede continuar mientras trabaja.")}</p>:null;
  const uploadField=(kind:"tax"|"bank")=><label className={styles.upload}>
    {busy?t("Working…","Procesando…"):kind==="tax"?t("Upload your latest filed business return","Cargar su última declaración empresarial presentada"):t("Upload PDF bank statements","Cargar estados bancarios en PDF")}
    <input type="file" accept={kind==="bank"?"application/pdf":"application/pdf,image/jpeg,image/png"} disabled={busy} onChange={event=>{const file=event.target.files?.[0];if(file)void upload(file,kind);event.target.value="";}}/>
  </label>;
  const bankReview=<section className={styles.sourceReview}>
    <h3>{t("Review the bank source","Revise la fuente bancaria")}</h3>
    {(evidence?.bank_account_selection_required||(evidence?.bank_accounts?.length||0)>1)&&<label className={styles.field}>{t("Which is your primary operating account?","¿Cuál es su cuenta operativa principal?")}
      <select disabled={busy} value={String(data?.report.facts.bank_account_key||evidence?.selected_bank_account_key||"")} onChange={event=>{const account=event.target.value;void saveAnswers({bank_months:null,bank_account_key:account}).then(()=>refreshEvidence()).catch(()=>setStatus(t("Account change was not saved. Please retry.","No se guardó el cambio de cuenta. Reintente.")))}}>
        <option value="" disabled>{t("Choose an account","Seleccione una cuenta")}</option>
        {evidence?.bank_accounts?.map(account=><option key={account.key} value={account.key}>{account.label} · {account.months_count} {t("months","meses")}</option>)}
      </select>
    </label>}
    {processing}
    {bankRows.length>0?<><BlueprintBankEvidence months={bankRows} locale={es?"es":"en"}/><p>{data?.mobile
      ? t("Confirm only what matches your records. If a figure is wrong or missing, refresh Plaid or check the selected operating account.","Confirme solo lo que coincide con sus registros. Si falta una cifra o es incorrecta, actualice Plaid o revise la cuenta operativa seleccionada.")
      : t("Confirm only what matches your records. If a figure is wrong or missing, upload a clearer statement or refresh the bank connection.","Confirme solo lo que coincide con sus registros. Si falta una cifra o es incorrecta, cargue un estado más claro o actualice la conexión bancaria.")}</p>
      <button disabled={busy||Boolean(evidence?.sources.bank_months?.conflicting)||evidence?.bank_account_selection_required} onClick={()=>void confirmBankEvidence()}>{t("Confirm extracted bank figures","Confirmar cifras bancarias extraídas")}</button></>:<p>{data?.mobile
        ? t("Bank figures will appear here once Plaid finishes reading your account activity.","Las cifras bancarias aparecerán aquí cuando Plaid termine de leer la actividad de su cuenta.")
        : t("Extracted bank figures will appear here after your connection or PDF statements are processed.","Las cifras bancarias extraídas aparecerán aquí después de procesar su conexión o estados en PDF.")}</p>}
    {!!evidence?.bank_conflicts?.length&&<p>{data?.mobile
      ? t("Some records disagree. Refresh Plaid and review the affected months. Conflicting figures stay unconfirmed.","Algunos registros no coinciden. Actualice Plaid y revise los meses afectados. Las cifras en conflicto quedan sin confirmar.")
      : t("Some source records disagree. Add a clearer source for those months; conflicting figures stay unconfirmed.","Algunos registros no coinciden. Agregue una fuente más clara para esos meses; las cifras en conflicto quedan sin confirmar.")}</p>}
  </section>;
  return <main className={styles.page}><div className={styles.shell}>
    <header className={styles.header}><QCMark size={32}/><div><span className={styles.eyebrow}>{t("YOUR PRIVATE PLAYBOOK","SU PLAN PRIVADO")}</span><h1>{t("Your next move,","Su próximo paso,")} {recipient.split(" ")[0]}.</h1></div><span className={styles.badge}>{t("Screening","Evaluación inicial")}</span></header>
    <nav className={styles.nav} aria-label={t("Blueprint sections","Secciones del plan")}>{([['blueprint',t('Your playbook','Su plan')],['tax',t('Tax records','Registros fiscales')],['banking',t('Bank records','Registros bancarios')],['forecast',t('Forecast','Pronóstico')],['share',t('Share PDF','Compartir PDF')]] as const).filter(([key])=>key!=='forecast'||data?.mobile).map(([key,label])=><button key={key} aria-current={view===key?'page':undefined} onClick={()=>{setView(key);setStatus("")}}>{label}</button>)}</nav>
    {!data?<section className={styles.card}><p>{status||t("Bringing your saved playbook together...","Reuniendo su plan guardado...")}</p><button onClick={()=>void refresh()}>{t("Try again","Reintentar")}</button></section>:<>
      {view==='blueprint'&&<>
        <section className={styles.card}><span className={styles.eyebrow}>{t("YOUR NEXT ACTION","SU PRÓXIMA ACCIÓN")}</span><h2>{firstAction?.label||t("Review your plan with your accountant.","Revise su plan con su contador.")}</h2>
          <p>{t("Keep your records, next actions and accountant worksheet together. Your personalized PDF brings the plan into one document to review and share.","Mantenga juntos sus registros, próximos pasos y hoja de trabajo para el contador. Su PDF personalizado reúne el plan en un documento para revisar y compartir.")}</p>
          <div className={styles.actions}><button className={styles.primary} onClick={()=>setView(firstAction?.key==="forecast"?"forecast":firstAction?.key==="bank"?"banking":firstAction?"tax":"share")}>{t("Continue my playbook","Continuar mi plan")}</button><button disabled={busy||!reportCurrent||data.pdf_status!=='ready'} onClick={()=>void download()}>{data.pdf_status==='ready'?t("Download my PDF","Descargar mi PDF"):t("Preparing your PDF...","Preparando su PDF...")}</button></div>
        </section>
        <section className={styles.card}><h2>{t("Your action plan","Su plan de acción")}</h2><ol className={styles.taskList}>{data.report.actions.map(action=><li key={action.key}>{action.label}</li>)}</ol></section>
        {data.report.accountant_worksheet&&<BlueprintAccountantWorksheet worksheet={data.report.accountant_worksheet} locale={es?"es":"en"} includeProgramTargets={false}/>}
        {data.pdf_status==='failed'&&<button onClick={()=>void retryPdf()}>{t("Retry PDF preparation","Reintentar la preparación del PDF")}</button>}
        <details className={styles.card}><summary>{t("Blueprint activity","Actividad del plan")}</summary>{activity.length?activity.map(event=><p key={event.id}>{event.title} <small>{new Date(event.created_at).toLocaleString(locale)}</small></p>):<p>{t("Your saved work and completed tasks will appear here.","Su trabajo guardado y tareas completadas aparecerán aquí.")}</p>}</details>
        <details className={styles.card}><summary>{t("Resources and accountant questions","Recursos y preguntas para el contador")}</summary>{data.report.resources.map(resource=><p key={resource.url}><a href={resource.url} target="_blank" rel="noopener noreferrer">{resource.label}</a></p>)}{data.report.accountant_guide.map(item=><p key={item}>{item}</p>)}</details>
      </>}
      {view==='tax'&&<section className={styles.card}>
        <span className={styles.eyebrow}>{t("TAX RECORDS","REGISTROS FISCALES")}</span><h2>{t("Start with your latest filed return","Comience con su última declaración presentada")}</h2>
        <p>{t("Upload the complete business return and schedules, or enter the tax figures you know. Lenders commonly review two years; this playbook starts with your latest return and helps you prepare the next one with your accountant.","Cargue la declaración empresarial completa y sus anexos, o ingrese las cifras fiscales que conoce. Los prestamistas suelen revisar dos años; este plan comienza con la última declaración y le ayuda a preparar la próxima con su contador.")}</p>
        <p>{t("Your source documents stay in this private room. Sharing your playbook gives your accountant access only to the personalized PDF you authorize.","Sus documentos fuente permanecen en esta sala privada. Al compartir su plan, el contador solo recibe acceso al PDF personalizado que usted autorice.")}</p>
        {data.mobile ? <label className={styles.upload}>{t("Add photos of the same filed return","Agregar fotos de la misma declaración")}<input type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={busy} onChange={event=>{const files=Array.from(event.target.files||[]); event.target.value="";void uploadPhotos(files);}}/></label> : uploadField("tax")}{processing}
        {taxSuggestions.length>0&&<details className={styles.sourceReview}><summary>{t("Review extracted tax figures","Revisar cifras fiscales extraídas")}</summary>
          <dl className={styles.worksheetRows}>{taxSuggestions.map(key=>{const extracted=evidence!.suggested_answers[key];const saved=data.report.facts[key];const differs=saved!=null&&saved!==""&&String(saved)!==String(extracted);return <div key={key}><dt>{taxLabels[key]}</dt><dd><strong>{displayValue(extracted)}</strong>{differs&&<p>{t("Your saved figure","Su cifra guardada")}: {displayValue(saved)}. {t("Kept as entered; review the tax fields below to make a correction.","Se conserva como la ingresó; revise los campos fiscales de abajo para corregirla.")}</p>}{evidence!.sources[key]?.conflicting&&<p>{t("Sources disagree. Review the return before correcting this field.","Las fuentes no coinciden. Revise la declaración antes de corregir este campo.")}</p>}</dd></div>})}</dl>
          <button disabled={busy||!missingTaxSuggestions.length} onClick={()=>void confirmTaxEvidence()}>{t("Use missing tax figures","Usar cifras fiscales faltantes")}</button><p>{t("This fills only blank fields. Saved figures and conflicting sources are kept for your review.","Solo se completan campos vacíos. Las cifras guardadas y fuentes en conflicto se conservan para su revisión.")}</p>
        </details>}
        <details className={styles.sourceReview}><summary>{t("Enter or correct tax figures manually","Ingresar o corregir cifras fiscales manualmente")}</summary>
          <div className={styles.returnFields}><label className={styles.field}>{taxLabels.tax_form}<select value={selectedReturnForm} onChange={event=>{const form=event.target.value;setValues(current=>({...current,tax_form:form}));void saveField("tax_form",form||null);}}>
            <option value="">{t("Unknown","No confirmado")}</option><option value="1120s">1120-S</option><option value="1065">1065</option><option value="1120">1120</option><option value="schedule_c">{t("Schedule C","Anexo C")}</option>{selectedReturnForm&&!["1120s","1065","1120","schedule_c"].includes(selectedReturnForm)&&<option value={selectedReturnForm} disabled>{t("Other saved return form","Otro formulario guardado")}</option>}
          </select></label>{[{key:"tax_year",min:1900,max:new Date().getFullYear()},{key:"period_months",min:1,max:12}].map(({key,min,max})=><label className={styles.field} key={key}>{taxLabels[key]}<input type="number" min={min} max={max} step={1} value={values[key]??""} onChange={event=>setValues(current=>({...current,[key]:event.target.value}))} onBlur={event=>{if(event.target.validity.valid)void saveField(key,number(event.target.value));else setStatus(t("Check the return year or period before saving.","Revise el año o período de la declaración antes de guardar."));}}/></label>)}</div>
          {["annual_revenue","tax_income","interest","depreciation","amortization"].map(key=><label className={styles.field} key={key}>{taxLabels[key]}<input aria-label={taxLabels[key]} inputMode="decimal" value={values[key]??""} onChange={event=>setValues(current=>({...current,[key]:event.target.value}))} onBlur={()=>{const value=number(values[key]??"");if(value===null||Number.isFinite(value))void saveField(key,value);}} placeholder={t("Unknown","No confirmado")}/></label>)}
        </details>
        <details className={styles.sourceReview}><summary>{t("Debt and planning details","Deudas y detalles de planificación")}</summary>
          {[["current_monthly_debt_payments",t("Current monthly business debt payments","Pagos mensuales actuales de deuda comercial")],["total_business_debt_balance",t("Total existing business debt balance","Saldo total de deuda comercial vigente")],["requested_amount",t("2027 borrowing goal","Objetivo de financiamiento 2027")],["planned_tax_income",t("Next-return earnings target (hypothetical)","Objetivo de ganancias futuras (hipotético)")]].map(([key,label])=><label className={styles.field} key={key}>{label}<input aria-label={label} inputMode="decimal" value={values[key]??""} onChange={event=>setValues(current=>({...current,[key]:event.target.value}))} onBlur={()=>{const value=number(values[key]??"");if(value===null||Number.isFinite(value))void saveField(key,value);}} placeholder={t("Unknown","No confirmado")}/>{["current_monthly_debt_payments","total_business_debt_balance"].includes(key)&&<small>{t("Enter 0 only when you confirmed there are no applicable payments or balances. Otherwise leave unknown blank.","Ingrese 0 solo si confirmó que no hay pagos o saldos aplicables. Si no sabe, deje en blanco.")}</small>}</label>)}
          {[["has_term_loans",t("Do you currently have any term loans?","¿Tiene préstamos a plazo vigentes?")],["more_than_two_mcas",t("Do you have more than two active MCAs?","¿Tiene más de dos MCA activos?")]].map(([key,label])=><fieldset className={styles.choice} key={key}><legend>{label}</legend>{[[true,t("Yes","Sí")],[false,t("No","No")],[null,t("Not sure","No sé")]].map(([value,text])=><button key={String(value)} aria-pressed={data.report.facts[key]===value} onClick={()=>void saveField(key,value)}>{text}</button>)}</fieldset>)}
        </details>
        <button onClick={()=>setView('blueprint')}>{t("I'll finish this later","Terminaré después")}</button>
      </section>}
      {view==='forecast'&&data.mobile&&<BlueprintForecastReview token={token} passcode={passcode} locale={es?"es":"en"} onChanged={()=>void refresh().catch(()=>undefined)}/>}
      {view==='banking'&&<section className={styles.card}>
        <span className={styles.eyebrow}>{t("BANK RECORDS","REGISTROS BANCARIOS")}</span><h2>{t("Choose how to add bank records","Elija cómo agregar registros bancarios")}</h2>
        {data.mobile ? <><h3>{t("Connect business banking with Plaid","Conecte su banca comercial con Plaid")}</h3><p>{t("Review read-only activity from one account. Six complete months are preferred and three are needed for bank analysis.","Revise la actividad de solo lectura de una cuenta. Se recomiendan seis meses completos y se necesitan tres para el análisis.")}</p><RoomActions token={token} passcode={passcode} roomKind="application" view="banking" locale={es?"es":"en"} playbookBanking onChanged={()=>{void refresh();void refreshEvidence();}}/>{bankReview}</> : bankMethod==='choose'?<><p>{t("Choose a bank connection or upload PDF statements. Both paths let you review the extracted source figures.","Elija una conexión bancaria o cargue estados en PDF. Ambas opciones le permiten revisar las cifras extraídas de la fuente.")}</p><div className={styles.methodGrid}>
          <button className={styles.methodCard} onClick={()=>setBankMethod("connect")}><strong>{t("Connect with Plaid","Conectar con Plaid")}</strong><span>{t("Authorize read-only access to your business bank records.","Autorice acceso de solo lectura a sus registros bancarios comerciales.")}</span></button>
          <button className={styles.methodCard} onClick={()=>setBankMethod("statements")}><strong>{t("Upload PDF statements","Cargar estados en PDF")}</strong><span>{t("Use complete statements downloaded from your bank.","Use estados completos descargados de su banco.")}</span></button>
        </div></>:<>
          {bankMethod==='connect'?<><h3>{t("Bank connection with Plaid","Conexión bancaria con Plaid")}</h3><p>{t("Review and authorize access before connecting. Your PIN continues to protect this room.","Revise y autorice el acceso antes de conectar. Su PIN sigue protegiendo esta sala.")}</p><RoomActions token={token} passcode={passcode} roomKind="application" view="banking" locale={es?"es":"en"} onChanged={()=>{void refresh();void refreshEvidence();}}/></>:<><h3>{t("PDF bank statements","Estados bancarios en PDF")}</h3><p>{t("Upload complete statement PDFs, including every page. AI will read the periods and figures for your review. You do not need to type statement amounts.","Cargue estados completos en PDF, incluidas todas las páginas. La IA leerá los períodos y las cifras para su revisión. No necesita escribir los montos del estado.")}</p>{uploadField("bank")}</>}
          <button className={styles.alternate} onClick={()=>setBankMethod(bankMethod==='connect'?"statements":"connect")}>{bankMethod==='connect'?t("Use PDF statements instead","Usar estados en PDF en su lugar"):t("Connect with Plaid instead","Conectar con Plaid en su lugar")}</button>
          {bankReview}
        </>}
        <p>{t("Tax returns have their own section.","Las declaraciones fiscales tienen su propia sección.")} <button className={styles.textButton} onClick={()=>setView("tax")}>{t("Go to tax records","Ir a registros fiscales")}</button></p>
      </section>}
      {view==='share'&&<section className={styles.card}><h2>{t("Bring your accountant into the conversation.","Incluya a su contador en la conversación.")}</h2><p>{t("They receive view/download access to this PDF only. Your tax returns and bank records stay private.","Recibirá acceso de lectura y descarga a este PDF. Sus declaraciones y registros bancarios permanecen privados.")}</p><form onSubmit={event=>void share(event)}><label className={styles.field}>{t("Accountant name","Nombre del contador")}<input required value={accountant.name} onChange={event=>{shareKey.current='';setAccountant({...accountant,name:event.target.value});}}/></label><label className={styles.field}>{t("Accountant email","Correo del contador")}<input required type="email" value={accountant.email} onChange={event=>{shareKey.current='';setAccountant({...accountant,email:event.target.value});}}/></label><label className={styles.permission}><input type="checkbox" required checked={accountant.authorized} onChange={event=>setAccountant({...accountant,authorized:event.target.checked})}/>{t("I authorize sharing this blueprint PDF with this accountant.","Autorizo compartir este PDF con este contador.")}</label><button className={styles.primary} disabled={busy||!reportCurrent||!accountant.authorized||data.pdf_status!=='ready'}>{t("Send secure PDF invitation","Enviar invitación segura al PDF")}</button></form><button disabled={busy} onClick={()=>void requestReferral()}>{t("Request an accountant introduction","Solicitar una presentación a un contador")}</button>{invitations.length>0&&<details><summary>{t("Manage PDF invitations","Administrar invitaciones al PDF")}</summary>{invitations.map(item=><div key={item.delivery_id}><p>{item.recipient_name} · {item.status}</p>{item.status!=="revoked"&&<button onClick={()=>void revokeInvitation(item.delivery_id)}>{t("Revoke access","Revocar acceso")}</button>}</div>)}</details>}</section>}
    </>}
    {data?.mobile && data.pdf_status==="waiting_evidence" && <section className={styles.card}><p>{t("Your return is being reviewed. You can finish later and use a limited playbook now.","Su declaración está en revisión. Puede terminar después y usar un plan limitado ahora.")}</p><button type="button" onClick={()=>void saveAnswers({tax_input_mode:"later"}).catch(()=>undefined)}>{t("Do this later","Hacerlo después")}</button></section>}
    {status&&data&&<p role="status" className={styles.status}>{status}</p>}
    {saveBlocked&&<div className={styles.card}><p>{t("Some edits are waiting to be saved. Review your figures, then refresh the saved version and retry these edits.","Hay cambios pendientes de guardar. Revise sus cifras; después actualice la versión guardada y reintente estos cambios.")}</p><button disabled={busy} onClick={()=>void retrySaving()}>{t("Refresh and retry saving","Actualizar y reintentar guardar")}</button></div>}
    {data&&!reportCurrent&&!unsavedCount&&!saveBlocked&&<button onClick={()=>void refresh().catch(()=>setStatus(t("Your figures are saved; the playbook update is still pending.","Sus cifras están guardadas; la actualización del plan sigue pendiente.")))}>{t("Refresh playbook","Actualizar el plan")}</button>}
    <footer>{unsavedCount?t("Some changes are waiting to be saved.","Hay cambios pendientes de guardar."):t("Autosaved. Your six-digit PIN protects this room.","Guardado automático. Su PIN de seis dígitos protege esta sala.")}</footer>
  </div></main>;
}
