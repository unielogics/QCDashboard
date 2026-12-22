import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { BankChange, BankConnection, ConnectionActivityPage } from "../src/lib/connectionActivity";

// The desk's home, a client's page and a file's suggestions, in a real browser:
// the real components with the app's own stylesheets, fed fictional files.
// Every hook is a stand-in, so no application records are read or changed.
//
// Three screens share one bundle, picked by ?view=:
//   desk    the operator dashboard (the intake files and their activity)
//   client  the Files and Messages panels on a client's page
//   file    one file's own AI suggestions
let script: Buffer;
let moduleCss: Buffer;
let globalCss: Buffer;
let extrasCss: Buffer;

const FIXTURES = String.raw`
const at=(minutes)=>new Date(Date.now()-minutes*60000).toISOString();
const lead=(id,business,person,extra={})=>({id,variant:'main_street_v1',client_id:'client-'+id,bucket_id:'bucket-'+id,bucket_name:business+' room',full_name:person,email:person.split(' ')[0].toLowerCase()+'@example.com',phone:'+17025550101',business_name:business,status:'reviewing',outcome_status:'submitted',underwriting_status:'collecting_docs',workspace_state:'active',workspace_state_reason:null,preferred_language:'en',booking_recommended:false,call_booked:false,file_count:4,missing_required_count:2,requested_loan_amount:250000,created_at:at(60*24*9),updated_at:at(35),last_message_at:at(20),archived_at:null,unseen_activity_count:0,...extra});
const leads=[
  lead('a','Harbor Auto Detail LLC','Dana Ruiz',{unseen_activity_count:3}),
  lead('b','Northside Bakery & Catering Company of Greater Las Vegas','Priyanka Venkataraman',{underwriting_status:'in_underwriting',status:'reviewed',file_count:11,missing_required_count:0,updated_at:at(60*5),last_message_at:null}),
  lead('c','Hale Holdings LLC','Lena Park, Esq.',{variant:'commercial_foreclosure_bailout_v1',client_id:'client-owner',underwriting_status:'term_sheet_provided',status:'reviewed',file_count:1,updated_at:at(60*30)}),
  lead('d','Sunrise Equipment Rental','Omar Haddad',{client_id:null,status:'collecting',underwriting_status:'submitted',file_count:0,missing_required_count:6,updated_at:at(60*24*3),last_message_at:null}),
];
const event=(id,kind,group,title,minutes,file,extra={})=>({id,occurred_at:at(minutes),kind,group,title,body:null,actor_label:null,visibility:'client',profile_id:'profile-'+file.id,intake_id:file.id,file_title:file.business_name,client_id:file.client_id,client_name:file.full_name,...extra});
const activity=[
  event('e1','document.received','documents','Bank statement received: October operating account',6,leads[0],{actor_label:'Dana Ruiz'}),
  event('e2','message.sent','messages','Dana Ruiz sent a message',18,leads[0]),
  event('e3','status.changed','status','Moved to In underwriting',95,leads[1],{actor_label:'Franco',visibility:'desk'}),
  // Written by the weekly reading of the debt schedules the day a file begins to stand out.
  event('e7','debt.paydowns_stand_out','status','Debts have paid down enough for another look',60*3,leads[1],{actor_label:'Qualified Commercial',visibility:'desk',body:'Northline Capital should be paid off by now.'}),
  event('e4','document.requested','documents','Asked for the 2025 business tax return',60*4,leads[1],{actor_label:'Franco'}),
  event('e5','offer.sent','messages','Term sheet sent to the client',60*26,leads[2],{client_name:'Marcus Hale'}),
  event('e6','review.completed','status','AI review completed',60*30,leads[2],{client_name:'Marcus Hale',visibility:'desk'}),
  ...Array.from({length:22},(_,index)=>event('more-'+index,'document.received','documents','Document received '+(index+1),60*40+index*30,leads[1])),
];
const suggestion=(id,title,days,extra={})=>({id,bucket_id:'bucket-a',status:'proposed',route:'admin',title,instructions:'The file has the 2024 return only; the program asks for the two most recent years.',rationale:'Recommended by the latest AI underwriting review.',created_by:'ai',created_at:at(60*24*days),updated_at:at(60*24*days),bucket_name:'Harbor Auto Detail LLC room',client_name:'Harbor Auto Detail LLC',intake_id:'a',href:'/admin/ai-underwriter-leads?lead=a',approvable_here:true,...extra});
const attentionItem=(key,kind,title,days,extra={})=>({item_key:key,queue_status:'active',queue_revision:1,queue_updated_at:null,queue_actor_name:null,queue_reason:null,duplicate_of:null,current_source_active:true,kind,severity:days>=14?'bad':'warn',title,detail:'No document has been uploaded since the file was opened.',age_days:days,count:1,href:'/admin/ai-underwriter-leads?lead=d',bucket_id:'bucket-d',intake_id:'d',profile_id:'profile-d',link_last_sent_at:null,actions:kind==='intake_no_files'?['resend_link']:[],...extra});
const unlinked=location.search.includes('unlinked');
const quiet=location.search.includes('quiet');
window.__fx={
  me:{id:'user-1',role:location.search.includes('underwriter')?'loan_exec':'super_admin',name:'Franco',ui_locale:'en',
    account_status:location.search.includes('suspended')?'suspended':location.search.includes('unknown-status')?undefined:'active'},
  summary:{generated_at:at(0),active:quiet?0:14,new_7d:quiet?0:3,no_documents:quiet?0:5,without_client:unlinked?2:0,stages:[['submitted',2],['collecting_docs',6],['in_underwriting',3],['term_sheet_provided',2],['approved',1],['closed_won',0]].map(([key,count])=>({key,count:quiet?0:count}))},
  attention:quiet?[]:[attentionItem('k1','intake_no_files','Sunrise Equipment Rental',16),attentionItem('k2','request_overdue','Northside Bakery & Catering Company of Greater Las Vegas',34,{detail:'4 checklist items have been open for more than 30 days.',count:4,intake_id:'b',href:'/admin/ai-underwriter-leads?lead=b'}),attentionItem('k3','action_items_stale','Harbor Auto Detail LLC',9,{detail:'2 AI suggestions have waited more than 7 days.',count:2,intake_id:'a',href:'/admin/ai-underwriter-leads?lead=a'})],
  leads:quiet?[]:leads,
  clients:[{id:'client-a',name:'Dana Ruiz'},{id:'client-b',name:'Priyanka Venkataraman'},{id:'client-owner',name:'Marcus Hale'}],
  activity:quiet?[]:activity,
  suggestions:quiet?[]:[suggestion('s1','Ask for the 2025 business tax return',16),suggestion('s2','Confirm the second owner on the application',3),suggestion('s3','Remind the client about the debt schedule',1,{route:'uploader',approvable_here:false,bucket_id:'bucket-b',client_name:'Northside Bakery & Catering Company of Greater Las Vegas',intake_id:'b'})],
  unread:[{intake_id:'a',sms:2,email:1},{intake_id:'b',sms:0,email:0},{intake_id:'c',sms:0,email:4},{intake_id:'d',sms:0,email:0},{intake_id:'e',sms:0,email:0}],
  // Two files with capital readiness: one being worked, one lost. Only the first is counted.
  unifiedRows:quiet?[]:[
    {id:'u-a',source_kind:'intake',source_id:'a',profile_id:'profile-a',intake_id:'a',pipeline_status:'in_underwriting',requested_amount:250000,capital_readiness_band:'ready_soon',capital_readiness_score:72,capital_readiness_evidence_coverage_pct:80,capital_readiness_critical_blocker_count:1,capital_readiness_overdue_milestone_count:0},
    {id:'u-lost',source_kind:'intake',source_id:'lost',profile_id:'profile-lost',intake_id:'lost',pipeline_status:'closed_lost',requested_amount:900000,capital_readiness_band:'one_plus_year',capital_readiness_score:31,capital_readiness_evidence_coverage_pct:80,capital_readiness_critical_blocker_count:4,capital_readiness_overdue_milestone_count:3},
  ],
  economics:Object.fromEntries(['requested','underwriting','approved','funded'].map((key,index)=>[key,{count:[8,3,1,2][index],value:[1850000,920000,310000,640000][index],forecast_earnings:[0,27600,9300,19200][index],forecasted_count:[0,3,1,2][index],forecast_coverage_pct:[0,100,100,100][index]}])),
  events:quiet?[]:[{id:'cal-1',title:'Pre-call with Harbor Auto Detail',starts_at:new Date(new Date().setHours(14,30,0,0)).toISOString(),who:'Dana Ruiz',kind:'call',status:'pending'}],
  clientFiles:[
    {id:'a',profile_id:'profile-a',bucket_id:'bucket-a',variant:'main_street_v1',full_name:'Dana Ruiz',business_name:'Harbor Auto Detail LLC',loan_purpose:'Working capital',status:'reviewed',outcome_status:'submitted',underwriting_status:'in_underwriting',workspace_state:'active',workspace_state_reason:null,requested_loan_amount:250000,file_count:9,missing_required_count:2,created_at:at(60*24*20),updated_at:at(60*3),last_message_at:at(25),archived_at:null},
    {id:'e',profile_id:'profile-e',bucket_id:'bucket-e',variant:'mca_refi_v1',full_name:'Dana Ruiz',business_name:'Harbor Auto Detail LLC',loan_purpose:'MCA refinance',status:'denied',outcome_status:'denied',underwriting_status:'denied',workspace_state:'closed',workspace_state_reason:'denied',requested_loan_amount:null,file_count:1,missing_required_count:0,created_at:at(60*24*200),updated_at:at(60*24*150),last_message_at:null,archived_at:null},
  ],
  communications:{file_count:2,counts:{sms:3,email:3},items:[
    {id:'reply:1',channel:'email',direction:'inbound',occurred_at:at(25),counterpart:'dana@harborautodetail.example',subject:'Re: Two documents still needed for your file',snippet:'Attached are the October statements. The tax return is with my accountant and I should have it Thursday.',status:'received',detail:'',context:'reply',actor_name:null,delivered_at:null,opened_at:null,can_open:false,intake_id:'a',file_title:'Harbor Auto Detail LLC'},
    {id:'send:2',channel:'email',direction:'outbound',occurred_at:at(60*5),counterpart:'dana@harborautodetail.example',subject:'Two documents still needed for your file',snippet:null,status:'delivered',detail:'',context:'manual',actor_name:'Franco',delivered_at:at(60*5),opened_at:at(60*4),can_open:true,intake_id:'a',file_title:'Harbor Auto Detail LLC'},
    {id:'sms:3',channel:'sms',direction:'inbound',occurred_at:at(60*6),counterpart:'+17025550101',subject:null,snippet:'Got it, uploading tonight',status:'received',detail:'',context:'reply',actor_name:null,delivered_at:null,opened_at:null,can_open:false,intake_id:'a',file_title:'Harbor Auto Detail LLC'},
    {id:'sms:4',channel:'sms',direction:'outbound',occurred_at:at(60*7),counterpart:'+17025550101',subject:null,snippet:'Your secure document room is ready. Use the link we emailed to upload your statements.',status:'delivered',detail:'',context:'room_link',actor_name:null,delivered_at:at(60*7),opened_at:null,can_open:false,intake_id:'a',file_title:'Harbor Auto Detail LLC'},
    {id:'sms:5',channel:'sms',direction:'outbound',occurred_at:at(60*24*150),counterpart:'+17025550101',subject:null,snippet:null,status:'blocked',detail:'No transactional SMS consent on file for this number.',context:'intake_link',actor_name:null,delivered_at:null,opened_at:null,can_open:false,intake_id:'e',file_title:'Harbor Auto Detail LLC'},
    {id:'send:6',channel:'email',direction:'outbound',occurred_at:at(60*24*150),counterpart:'dana@harborautodetail.example',subject:'An update on your MCA refinance request',snippet:null,status:'sent',detail:'',context:'file_updates',actor_name:null,delivered_at:null,opened_at:null,can_open:false,intake_id:'e',file_title:'Harbor Auto Detail LLC'},
  ]},
  decided:[],
  // The weekly reading of every debt schedule: one file that stands out, and a closed one with a debt about to finish.
  paydowns:{computed_at:'2026-11-29T08:40:00Z',ready:quiet?0:1,soon:quiet?0:1,new:quiet?0:1,thresholds:{advance_paid_pct:50,balance_down_pct:20,payoff_soon_days:60},files:quiet?[]:[
    {profile_id:'profile-a',intake_id:'a',business_name:'Harbor Auto Detail LLC',full_name:'Dana Ruiz',variant:'main_street_v1',workspace_state:'active',workspace_state_reason:null,status:'ready',ready_since:'2026-11-22',is_new:true,computed_on:'2026-11-29',debts:3,tracked:3,as_of_earliest:'2026-09-01',stated_total:310000,estimated_total:229500,paid_since:80500,monthly_stated:24251.67,monthly_freed:10500,headline:'Northline Capital should be paid off by now: $10,500 a month of payments should have stopped. Balances are down about $80,500 (26%) since Sep 1, 2026.',signals:[]},
    {profile_id:'profile-e',intake_id:'e',business_name:'Sunrise Equipment Rental',full_name:'Omar Haddad',variant:'mca_refi_v1',workspace_state:'closed',workspace_state_reason:'denied',status:'soon',ready_since:null,is_new:false,computed_on:'2026-11-29',debts:1,tracked:1,as_of_earliest:'2026-10-15',stated_total:42000,estimated_total:36400,paid_since:5600,monthly_stated:4200,monthly_freed:0,headline:'Kestrel Funding finishes around Jan 12, 2027.',signals:[]},
  ]},
  refreshed:0,
};
if (location.search.includes('plaid')) {
  const rows=window.__fx.unifiedRows;
  const bank={connection_count:2,auto_refresh_count:2,status:'active',last_evidence_at:'2026-12-01T16:00:00Z',next_refresh_at:'2026-12-31T16:00:00Z',latest_report_status:'ingested'};
  Object.assign(rows[0],{title:'Harbor Autos',plaid_monitoring:bank});
  Object.assign(rows[1],{title:'Former Applicant',plaid_monitoring:{...bank,status:'paused',auto_refresh_count:0,next_refresh_at:null}});
  if (location.search.includes('dealer-only')) rows.push({id:'dealer:demo',source_kind:'dealer',source_id:'demo',dealer_id:'demo',title:'Dealer Only',plaid_monitoring:bank});
  const added=(id,title,plaid_monitoring)=>({id,source_kind:'intake',source_id:id,profile_id:'profile-'+id,intake_id:id,title,pipeline_status:'submitted',plaid_monitoring});
  rows.push({...rows[0],id:'another-source'},added('b','Brooklyn Hardware',{...bank,status:'reconnect',auto_refresh_count:1,latest_report_status:'ingest_error'}),added('c','City Studio',{...bank,status:'pending',latest_report_status:'ready'}),added('d','No Bank',null));
}`;

test.beforeAll(async () => {
  const root = process.cwd();
  const projectRequire = createRequire(path.join(root, "package.json"));
  const vitestRequire = createRequire(projectRequire.resolve("vitest/package.json"));
  const viteRequire = createRequire(vitestRequire.resolve("vite/package.json"));
  const esbuild = viteRequire("esbuild");
  const directory = await mkdtemp(path.join(os.tmpdir(), "qc-files-desk-"));
  const hooksSource = await readFile(path.join(root, "src/hooks/useApi.ts"), "utf8");
  const hookNames = [...hooksSource.matchAll(/export (?:async )?(?:function|const|class) (\w+)/g)].map((match) => match[1]);
  // Stand-ins that answer from the fixture, and re-render when it changes.
  const standIns: Record<string, string> = {
    useCurrentUser: "()=>({data:window.__fx.me,isLoading:false,authScope:location.search.includes('no-session')?null:'fixture',authReady:!location.search.includes('no-session')})",
    useDevUser: "()=>'fixture'",
    useAuthedApi: "()=>call",
    useIntakeDeskSummary: "()=>({data:window.__fx.summary,isError:false,refetch:async()=>{}})",
    // One object per page of the queue, as a query cache would hand back: the panel keeps the last one it saw.
    useAttentionQueue: "(enabled,options)=>{const key=(options?.limit??60)+':'+(options?.offset??0);if(!queuePages.has(key)){const items=window.__fx.attention;queuePages.set(key,{generated_at:new Date().toISOString(),items:items.slice(options?.offset??0,(options?.offset??0)+(options?.limit??60)),counts:{},total:items.length,hidden_total:0,status_counts:{active:items.length,archived:0,dismissed:0,duplicate:0},filtered_total:items.length,limit:options?.limit??60,offset:options?.offset??0})}return {data:queuePages.get(key),isLoading:false,isFetching:false,isError:false,refetch:async()=>{}}}",
    useSendRoomReminder: "()=>({isPending:false,variables:null,mutateAsync:async()=>({overall_status:'sent'})})",
    useUpdateAttentionItem: "()=>({isPending:false,variables:null,mutateAsync:async()=>({})})",
    useProposedActionItems: "(enabled,status,bucketId)=>{useVersion();return {data:enabled===false?undefined:window.__fx.suggestions.filter(item=>!bucketId||item.bucket_id===bucketId),isLoading:false,isError:false,refetch:async()=>{}}}",
    useDecideActionItem: "()=>({isPending:false,mutateAsync:async(args)=>{window.__fx.decided.push(args);window.__fx.suggestions=window.__fx.suggestions.filter(item=>item.id!==args.itemId);bump();return {}}})",
    useUnifiedOperatorFiles: "()=>{useVersion();return {data:{items:window.__fx.unifiedRows,rollup:{total:window.__fx.unifiedRows.length,working:9,pipeline_economics:window.__fx.economics}},isLoading:false,isError:location.search.includes('fail-refresh')&&!window.__fx.retried,refetch:()=>{window.__fx.retried=true;bump();}}}",
    useClients: "()=>({data:window.__fx.clients})",
    useFileActivity: "(group,options)=>{const all=window.__fx.activity.filter(item=>group==='all'||item.group===group);const limit=options?.limit??40;return {data:{items:all.slice(0,limit),next_before:all.length>limit?all[limit-1].occurred_at:null},isLoading:false,isFetching:false,isError:false,refetch:async()=>{}}}",
    useIntakeCommunicationUnreadBatch: "()=>({data:{items:window.__fx.unread},isLoading:false,isError:false})",
    useClientFiles: "()=>({data:window.__fx.clientFiles,isLoading:false,isError:false,refetch:async()=>{}})",
    useClientCommunications: "()=>({data:window.__fx.communications,isLoading:false,isError:false,refetch:async()=>{}})",
    useCommsMessage: "(id)=>({data:id?{id,source:'message_sends',channel:'email',direction:'outbound',context:'manual',to:'dana@harborautodetail.example',subject:'Two documents still needed for your file',status:'delivered',detail:'',provider:'ses',provider_message_id:'m-1',occurred_at:new Date().toISOString(),delivered_at:null,opened_at:null,actor_name:'Franco',actor_label:'operator',job:null,request_id:null,has_body:true,secrets_masked:true,body_text:'Hi Dana,\\n\\nTwo items are still open on your file: the October bank statement and your 2025 business tax return.\\n\\nYou can upload both in your secure room.',body_html:null,cc:[],attachments:[],caused_by:[]}:undefined,isLoading:false,isError:false})",
  };
  const mocks: Record<string, string> = {
    "@/hooks/useApi": `import {useSyncExternalStore} from 'react';
      let version=0;const listeners=new Set();const bump=()=>{version+=1;listeners.forEach(fn=>fn())};
      const queuePages=new Map();
      const useVersion=()=>useSyncExternalStore(fn=>{listeners.add(fn);return()=>listeners.delete(fn)},()=>version);
      const call=async(path)=>{
        if(String(path).startsWith('/admin/connection-activity'))return window.fixtureConnectionActivity
          ?window.fixtureConnectionActivity(path)
          :{checked_at:'2026-12-20T09:31:00Z',environment:'sandbox',plaid_enabled:true,email_recipient:null,email_ready:false,connections:[],events:[],has_more_events:false};
        if(String(path).startsWith('/admin/ai-underwriter-leads?'))return {items:window.__fx.leads,total:window.__fx.summary.active,limit:10,offset:0};if(String(path)==='/operator-files/debt-paydowns')return window.__fx.paydowns;if(String(path)==='/operator-files/debt-paydowns/refresh'){window.__fx.refreshed+=1;return {...window.__fx.paydowns,computed_at:'2026-12-01T15:00:00Z'}};throw new Error('Unexpected API request '+path)};
      ${hookNames.map((name) => `export const ${name}=${standIns[name] ?? "()=>({})"};`).join("\n")}`,
    "next/link": "export default function Link({href,children,prefetch,...props}){return <a href={href} {...props}>{children}</a>}",
    "next/navigation": "const router={push:url=>{window.__navigated=url},replace:url=>{window.__navigated=url}};export const useRouter=()=>router;export const useSearchParams=()=>new URLSearchParams(location.search);export const usePathname=()=>'/';export const useParams=()=>({});",
  };
  await esbuild.build({
    stdin: { resolveDir: root, loader: "tsx", contents: `import React from 'react';import{createRoot}from'react-dom/client';import{QueryClient,QueryClientProvider}from'@tanstack/react-query';
      ${FIXTURES}
      import{OperatorFilesDesk}from'@/app/components/OperatorFilesDesk';import{ClientFilesPanel,ClientMessagesPanel}from'@/components/client/ClientFilesAndMessages';import{AiSuggestionsPanel}from'@/components/operator/AiSuggestionsPanel';
      const view=new URLSearchParams(location.search).get('view')||'desk';
      const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
      function App(){
        if(view==='client')return <div className="grid"><ClientFilesPanel clientId="client-a" clientName="Dana Ruiz"/><ClientMessagesPanel clientId="client-a" clientName="Dana Ruiz"/></div>;
        if(view==='file')return <AiSuggestionsPanel bucketId="bucket-a"/>;
        return <OperatorFilesDesk firstName="Franco" greeting="Good morning" locale={location.search.includes("spanish")?"es":"en"} events={window.__fx.events}/>;
      }
      createRoot(document.getElementById('root')).render(<QueryClientProvider client={client}><App/></QueryClientProvider>);` },
    outfile: path.join(directory, "app.js"), bundle: true, format: "iife", platform: "browser", jsx: "automatic", nodePaths: [path.join(root, "node_modules")], alias: { "@": path.join(root, "src") },
    // Never the default API address: on the build box that is the production API.
    define: { "process.env": JSON.stringify({ NODE_ENV: "development", NEXT_PUBLIC_API_URL: "http://api.files-desk.test" }), "process.env.NODE_ENV": '"development"' }, loader: { ".module.css": "local-css" }, logLevel: "silent",
    plugins: [{ name: "files-desk-fixtures", setup(build: { onResolve: (filter: { filter: RegExp }, callback: (args: { path: string }) => unknown) => void; onLoad: (filter: { filter: RegExp; namespace: string }, callback: (args: { path: string }) => unknown) => void }) {
      build.onResolve({ filter: /.*/ }, (args) => args.path in mocks ? { path: args.path, namespace: "files-desk-fixture" } : undefined);
      build.onLoad({ filter: /.*/, namespace: "files-desk-fixture" }, (args) => ({ contents: mocks[args.path], loader: "tsx", resolveDir: root }));
    } }],
  });
  script = await readFile(path.join(directory, "app.js"));
  moduleCss = await readFile(path.join(directory, "app.css"));
  execFileSync(process.execPath, [projectRequire.resolve("tailwindcss/lib/cli.js"), "-i", "src/app/globals.css", "-o", path.join(directory, "globals.css")], { cwd: root, stdio: "ignore" });
  globalCss = await readFile(path.join(directory, "globals.css"));
  extrasCss = await readFile(path.join(root, "src/app/app-extras.css"));
});

// The shell the pages sit in: a 242px rail and one scrolling content column.
const PAGE = `<html data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/globals.css"><link rel="stylesheet" href="/extras.css"><link rel="stylesheet" href="/app.css"></head>
<body><div class="app" id="shell"><div id="rail"></div><main class="content content--wide" id="scroller"><div id="root"></div></main></div>
<style>#shell{display:grid;grid-template-columns:242px minmax(0,1fr);min-height:100vh}@media(max-width:900px){#shell{grid-template-columns:minmax(0,1fr)}#rail{display:none}}</style>
<script src="/app.js"></script></body></html>`;

async function open(page: Page, query: string) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.stack ?? error.message));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  await page.route("**/*", (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === "/app.js") return route.fulfill({ contentType: "text/javascript", body: script });
    if (pathname === "/app.css") return route.fulfill({ contentType: "text/css", body: moduleCss });
    if (pathname === "/globals.css") return route.fulfill({ contentType: "text/css", body: globalCss });
    if (pathname === "/extras.css") return route.fulfill({ contentType: "text/css", body: extrasCss });
    if (pathname === "/") return route.fulfill({ contentType: "text/html", body: PAGE });
    return route.fulfill({ status: 404, body: "" });
  });
  await page.goto(`http://files-desk.test/${query}`);
  return errors;
}

/** Nothing spills: the page does not scroll sideways and nothing leaves the content column. */
async function expectNoSpill(page: Page) {
  const spill = await page.evaluate(() => {
    const main = document.getElementById("scroller")!;
    const frame = main.getBoundingClientRect();
    const offenders: string[] = [];
    for (const element of main.querySelectorAll<HTMLElement>("*")) {
      const rect = element.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      // Content inside a scrolling table wrapper is allowed to be wider than it.
      if (element.closest(".tblwrap") && !element.classList.contains("tblwrap")) continue;
      if (rect.right > frame.right + 1 || rect.left < frame.left - 1) offenders.push(`${element.tagName}.${element.className} ${Math.round(rect.left)}–${Math.round(rect.right)}`);
    }
    return { sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth, offenders: offenders.slice(0, 5) };
  });
  expect(spill.sideways, "the page scrolls sideways").toBeLessThanOrEqual(0);
  expect(spill.offenders, "elements leave the content column").toEqual([]);
}

const shot = (page: Page, name: string, project: string) =>
  process.env.QC_SHOT_DIR ? page.screenshot({ path: path.join(process.env.QC_SHOT_DIR, `${name}-${project}.png`), fullPage: true }) : Promise.resolve();

const activityPath = "/admin/connection-activity";
const activityPanel = (page: Page) => page.getByRole("region", { name: "Connection activity" });

async function mockActivity(page: Page) {
  const bank: BankConnection = {
    owner_kind: "application", owner_id: "profile-1", item_id: "a1234567-1111-2222-3333-444444444444",
    business_name: "Northside Bakery", institution_name: "Orchard Bank",
    banking_url: "https://app.qualifiedcommercial.com/files/intake-1?section=banking",
    status: "active", auto_refresh: true, reason: null,
    connected_at: "2026-11-01T01:00:00Z", last_change_at: "2026-12-09T14:02:00Z",
    last_sync_at: "2026-12-17T15:15:00Z", last_evidence_at: "2026-12-15T14:20:00Z",
    last_updated_at: "2026-12-20T08:30:00Z", last_webhook_at: "2026-12-20T08:20:00Z",
    next_refresh_at: "2026-12-30T17:00:00Z", latest_report_status: "ingested",
  };
  const second: BankConnection = { ...bank, item_id: "b1234567-1111-2222-3333-444444444444",
    institution_name: "Prairie Credit Union", status: "reconnect", reason: "Bank consent expired.",
    last_change_at: "2026-12-20T09:00:00Z", last_evidence_at: null, latest_report_status: "ingest_error", next_refresh_at: null };
  const audit: BankConnection = { ...bank, owner_kind: "dealer", owner_id: "dealer-2", item_id: "c1234567-1111-2222-3333-444444444444",
    business_name: "Northside Bakery Wholesale Operations LLC", institution_name: "Acorn Local",
    banking_url: "https://audit.qualifiedcommercial.com/dealers/dealer-2/documents#plaid",
    status: "paused", auto_refresh: false, refresh_cadence: "every_3_days", reason: "Automatic refresh paused.",
    next_activity_at: "2026-12-30T17:00:00Z", next_statement_at: "2027-01-16T17:00:00Z" };
  const start: BankConnection = { ...bank, item_id: null, owner_id: "profile-5", business_name: "New Owner LLC",
    institution_name: null, banking_url: null, status: "not_connected", connected_at: null, last_updated_at: null,
    last_sync_at: null, last_webhook_at: null, last_change_at: null, last_evidence_at: null, next_refresh_at: null,
    auto_refresh: false, latest_report_status: null };
  const older: BankChange = { ...second, id: "event-1", event_type: "connected", occurred_at: "2026-11-01T02:00:00Z",
    reason: null, email_state: "sent", emailed_at: "2026-11-01T02:00:01Z" };
  const snapshot: ConnectionActivityPage = {
    checked_at: "2026-12-20T11:10:00Z", environment: "production", plaid_enabled: true,
    email_ready: true, email_recipient: "alerts@example.test",
    connections: [bank, second, audit, start, { ...audit, item_id: "detached", status: "disconnected",
      reason: "Connection removed.", institution_name: "River Bank", banking_url: "https://audit.qualifiedcommercial.com/dealers/other/documents#plaid" }],
    events: [
      { ...second, id: "event-3", event_type: "reconnect_required", occurred_at: "2026-12-20T09:00:00Z", email_state: "retry", emailed_at: null },
      { ...audit, id: "event-2", event_type: "paused", occurred_at: "2026-12-09T14:02:00Z", email_state: "uncertain", emailed_at: null },
    ],
    has_more_events: true,
  };
  const state = { snapshot, calls: [] as string[], fail: false };
  await page.exposeFunction("fixtureConnectionActivity", (path: string) => {
    state.calls.push(path);
    if (state.fail) throw new Error("Test request failed");
    const params = new URL(path, "https://example.test").searchParams;
    const before = params.get("before");
    const item = params.get("item_id");
    return {
      ...snapshot, has_more_events: !before && snapshot.has_more_events,
      events: (before ? [older] : snapshot.events).filter(event => !item || item === event.item_id),
    };
  });
  return state;
}

test("connection activity deep link shows each bank's sync, evidence, refresh and correct business", async ({ page }, info) => {
  const state = await mockActivity(page);
  const errors = await open(page, "?view=desk&plaid#connection-activity");
  const panel = activityPanel(page);
  await expect(panel.getByRole("heading")).toBeInViewport({ ratio: 1 });
  await expect(panel).toContainText("Plaid enabled");
  await expect(panel).toContainText("Email alerts enabled");
  await expect(panel).toContainText("alerts@example.test");
  await expect(panel).toContainText("History and alerts start at activation");
  await expect(panel).toContainText("Latest change");
  await expect(panel).toContainText("Email retry pending");
  const rows = panel.getByRole("article");
  await expect(rows).toHaveCount(5);
  const reconnect = rows.first();
  await expect(reconnect).toContainText("Prairie Credit Union");
  await expect(reconnect).toContainText("Bank consent expired.");
  await expect(reconnect).toContainText("Import failed");
  await expect(reconnect).toContainText("Latest evidence—");
  await expect(reconnect).toContainText("Next refresh—");
  const paused = rows.filter({ hasText: "Acorn Local" });
  await expect(paused).toContainText("Auto-refresh off");
  await expect(paused).toContainText("Activity frequency · Every 3 days");
  await expect(rows.filter({ hasText: "Activity frequency" })).toHaveCount(1);
  await expect(paused.locator("dt", { hasText: "Next activity check" })).toHaveCount(0);
  await expect(paused.locator("dt", { hasText: "Next statement PDF check" })).toHaveCount(0);
  await expect(paused).toContainText("Next refresh—");
  await expect(paused.getByRole("link")).toHaveAttribute("href", "https://audit.qualifiedcommercial.com/dealers/dealer-2/documents#plaid");
  await expect(rows.filter({ hasText: "River Bank" }).getByRole("link")).toHaveCount(0);
  const active = rows.filter({ hasText: "Orchard Bank" });
  await expect(active.getByRole("link")).toHaveAttribute("href", "https://app.qualifiedcommercial.com/files/intake-1?section=banking");
  for (const [label, expected] of [["Last sync", "last_sync_at"], ["Latest evidence", "last_evidence_at"], ["Next refresh", "next_refresh_at"], ["Last change", "last_change_at"]] as const) {
    await expect(active.locator("dt", { hasText: label }).locator("..").locator("time")).toHaveAttribute("datetime", state.snapshot.connections[0][expected]!);
  }
  await expect(rows.last()).toContainText("Not connected");
  await expect(rows.last().getByRole("button")).toHaveCount(0);
  await expectNoSpill(page);
  await page.screenshot({ path: info.outputPath("connection-activity.png"), animations: "disabled" });
  await active.getByText("Details").click();
  await expect(active).toContainText("Record updated");
  await expect(active.locator("time[datetime='2026-12-20T08:30:00Z']")).toBeVisible();
  await panel.getByRole("combobox", { name: "Connection status" }).selectOption("attention");
  await expect(rows).toHaveCount(3);
  await panel.getByRole("searchbox").fill("LOCAL");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Acorn Local");
  expect(state.calls).toEqual([activityPath]);
  expect(errors).toEqual([]);
});

test("Audit connection activity separates transaction checks from bank PDF checks", async ({ page }) => {
  const { snapshot } = await mockActivity(page);
  const audit = snapshot.connections[2];
  Object.assign(audit, { status: "active", auto_refresh: true, reason: null, refresh_cadence: "biweekly" });
  const errors = await open(page, "?view=desk&plaid#connection-activity");
  const row = activityPanel(page).getByRole("article").filter({ hasText: "Acorn Local" });
  await expect(row).toContainText("Activity frequency · Every 2 weeks");
  await row.getByText("Details").click();
  for (const [label, value] of [["Next activity check", audit.next_activity_at], ["Next statement PDF check", audit.next_statement_at]] as const) {
    await expect(row.locator("dt", { hasText: label }).locator("..").locator("time")).toHaveAttribute("datetime", value!);
  }
  await expectNoSpill(page);
  expect(errors).toEqual([]);
});

test("connection activity opens after email sign-in without a fragment and respects other anchors", async ({ page }) => {
  const state = await mockActivity(page);
  const errors = await open(page, "?workspace=connection-activity");
  const heading = activityPanel(page).getByRole("heading");
  await expect(heading).toBeInViewport({ ratio: 1 });
  await expect(activityPanel(page)).toContainText("Orchard Bank");
  expect(state.calls).toEqual([activityPath]);
  await page.getByRole("link", { name: "Readiness & Plaid" }).click();
  await expect(page.getByRole("heading", { name: "Plaid monitoring" })).toBeInViewport({ ratio: 1 });
  expect(errors).toEqual([]);
});

test("connection activity opens from the shortcut, filters history by bank and paginates email states", async ({ page }, info) => {
  const state = await mockActivity(page);
  const errors = await open(page, "?view=desk&plaid");
  await page.getByRole("link", { name: "Connection activity" }).click();
  const panel = activityPanel(page);
  await expect(panel.getByRole("heading")).toBeInViewport({ ratio: 1 });
  const rows = panel.getByRole("article");
  await panel.getByRole("button", { name: /History for Northside Bakery · Prairie/ }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Reconnect required");
  const itemPath = activityPath + "?item_id=" + state.snapshot.connections[1].item_id;
  expect(state.calls.at(-1)).toBe(itemPath);
  await panel.getByRole("combobox", { name: "Email status" }).selectOption("sent");
  await expect(panel).toContainText("No matches in loaded records");
  await panel.getByRole("button", { name: "Load older events" }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Email accepted by provider");
  await expect(rows.first().locator("time").last()).toHaveAttribute("datetime", "2026-11-01T02:00:01Z");
  expect(state.calls.at(-1)).toBe(itemPath + "&before=event-3");
  await panel.getByRole("button", { name: "All connections" }).click();
  await expect(rows).toHaveCount(2);
  await expect(rows.last()).toContainText("Email unconfirmed");
  await expectNoSpill(page);
  await page.screenshot({ path: info.outputPath("connection-history.png"), animations: "disabled" });
  await panel.getByRole("combobox", { name: "Change type" }).selectOption("paused");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Acorn Local");
  await panel.getByRole("button", { name: "Connections", exact: true }).click();
  await expect(rows).toHaveCount(5);
  expect(errors).toEqual([]);
});

test("connection activity drops stale state on refresh failure and distinguishes disabled services", async ({ page }) => {
  const state = await mockActivity(page);
  const errors = await open(page, "?view=desk&plaid#connection-activity");
  const panel = activityPanel(page);
  const refresh = panel.getByRole("button", { name: "Refresh activity" });
  await expect(panel).toContainText("Orchard Bank");
  state.fail = true;
  await refresh.click();
  await expect(panel.getByRole("alert")).toContainText("Could not load connection activity");
  await expect(panel).not.toContainText("Orchard Bank");
  await expect(panel).not.toContainText("alerts@example.test");
  state.fail = false;
  Object.assign(state.snapshot, { plaid_enabled: false, email_ready: false, email_recipient: null, events: [], has_more_events: false });
  await refresh.click();
  await expect(panel).toContainText("Plaid disabled");
  await expect(panel).toContainText("Email alerts unavailable");
  await expect(panel).not.toContainText("Auto-refresh on");
  await panel.getByRole("button", { name: "Event history" }).click();
  await expect(panel).toContainText("No changes recorded yet");
  expect(errors).toEqual([]);
});

test("connection activity stays private outside an active authenticated super admin session", async ({ page }) => {
  const state = await mockActivity(page);
  const errors = await open(page, "?view=desk&plaid&underwriter#connection-activity");
  for (const mode of ["underwriter", "suspended", "unknown-status", "no-session"]) {
    if (mode !== "underwriter") await page.goto("http://files-desk.test/?view=desk&plaid&" + mode + "#connection-activity");
    const monitor = page.getByRole("region", { name: "Plaid monitoring" });
    await expect(monitor.getByRole("article")).toHaveCount(4);
    await expect(activityPanel(page)).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Connection activity" })).toHaveCount(0);
  }
  expect(state.calls).toEqual([]);
  await page.goto("http://files-desk.test/?view=desk&plaid#connection-activity");
  await expect(activityPanel(page)).toContainText("Orchard Bank");
  await page.evaluate(() => {
    const fixture = window as typeof window & { __fx: { me: { role: string } } };
    fixture.__fx.me.role = "loan_exec";
  });
  await page.getByRole("button", { name: "Refresh status", exact: true }).click();
  await expect(activityPanel(page)).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Connection activity" })).toHaveCount(0);
  expect(state.calls).toEqual([activityPath]);
  expect(errors).toEqual([]);
});

test("connection activity distinguishes deleted links, never-linked companies and remaining authorized refreshes", async ({ page }) => {
  const { snapshot } = await mockActivity(page);
  snapshot.connections[1].next_refresh_at = "2026-12-24T09:00:00Z";
  snapshot.connections.push({ ...snapshot.connections[3], owner_id: "old", status: "disconnected",
    business_name: "Former customer", last_change_at: "2026-12-10T14:00:00Z" });
  const errors = await open(page, "?view=desk&plaid#connection-activity");
  const panel = activityPanel(page);
  const reconnect = panel.getByRole("article").filter({ hasText: "Prairie" });
  await expect(reconnect).toContainText("Refresh scheduled");
  await expect(reconnect.locator('time[datetime="2026-12-24T09:00:00Z"]')).toBeVisible();
  await panel.getByRole("button", { name: "Show more" }).click();
  const former = panel.getByRole("article").filter({ hasText: "Former customer" });
  await expect(former).toContainText("Disconnected");
  await expect(former).not.toContainText("No bank linked yet");
  await expect(former.locator("time")).toHaveAttribute("datetime", "2026-12-10T14:00:00Z");
  await expect(panel.getByRole("article").filter({ hasText: "New Owner" })).toContainText("No bank linked yet");
  expect(errors).toEqual([]);
});

test("Spanish connection activity fits long labels and suppresses foreign banking destinations", async ({ page }) => {
  const { snapshot } = await mockActivity(page);
  const bank = snapshot.connections[0];
  bank.business_name = "Taller".repeat(25);
  bank.banking_url = "https://app.qualifiedcommercial.com.example.test/files/intake-1?section=banking";
  const errors = await open(page, "?view=desk&plaid&spanish#connection-activity");
  const panel = page.getByRole("region", { name: "Actividad de conexiones" });
  await expect(panel.getByRole("article").filter({ hasText: "Orchard Bank" })).toContainText("Sin enlace de banca");
  await expect(panel).toContainText("Próxima actualización");
  await expect(panel).toContainText("Frecuencia de actividad · Cada 3 días");
  await expectNoSpill(page);
  await panel.getByRole("button", { name: "Historial", exact: true }).click();
  await expect(panel).toContainText("Correo sin confirmar");
  await expectNoSpill(page);
  expect(errors).toEqual([]);
});

test("Plaid monitoring reveals reconnects before scoring, supports closed profiles, and separates saved and pending reports", async ({ page }, info) => {
  const errors = await open(page, "?view=desk&plaid");
  const shortcut = page.getByRole("link", { name: "Readiness & Plaid" });
  await expect(shortcut).toContainText("2");
  await shortcut.click();
  const monitor = page.getByRole("region", { name: "Plaid monitoring" });
  const rows = monitor.getByRole("article");
  await expect(rows).toHaveCount(4);
  await expect(monitor).toContainText("1 active · 2 need attention · 1 pending");
  await expect(rows.first()).toContainText("Readiness not calculated");
  await expect(rows.first()).toContainText("Auto-refresh 1 / 2");
  await expect(rows.first()).toContainText("Reconnect");
  await expect(rows.first()).toContainText("Import failed");
  await expect(rows.first().getByRole("link", { name: "Open banking for Brooklyn Hardware" })).toHaveAttribute("href", "/files/b?section=banking");
  await expect(rows.nth(1)).toContainText("Closed file");
  await expect(rows.nth(1)).toContainText("Paused");
  await expect(rows.nth(2)).toContainText("Importing");
  await expect(rows.last()).toContainText("Saved");
  await expect(rows.last()).toContainText("Latest evidence · Dec 1, 2026");
  await expect(rows.last()).toContainText("Next refresh · Dec 31, 2026");
  await expect(rows.last().getByRole("link", { name: "Harbor Autos", exact: true })).toHaveAttribute("href", "/files/a?section=financials");
  await expect(page.getByRole("region", { name: "Capital Readiness overview" })).toContainText("Critical blockers1");
  await expectNoSpill(page);
  await shot(page, "desk-plaid", info.project.name);
  const filter = monitor.getByRole("combobox");
  await filter.selectOption("attention");
  await expect(rows).toHaveCount(2);
  await filter.selectOption("ready_soon");
  await expect(rows).toHaveCount(1);
  await filter.selectOption("all");
  await monitor.getByRole("searchbox").fill("no bank");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("No connection");
  expect(errors).toEqual([]);
});

test("Plaid monitoring opens Capital OS banking before a dealer has a funding file", async ({ page }) => {
  const errors = await open(page, "?view=desk&plaid&dealer-only");
  const monitor = page.getByRole("region", { name: "Plaid monitoring" });
  await monitor.getByRole("searchbox").fill("dealer only");
  await expect(monitor.getByRole("article")).toContainText("Readiness not calculated");
  await expect(monitor.getByRole("link", { name: "Open banking for Dealer Only" }))
    .toHaveAttribute("href", "https://audit.qualifiedcommercial.com/dealers/demo/documents#plaid");
  expect(errors).toEqual([]);
});

test("Plaid monitoring hides stale data after failed refresh and recovers on retry", async ({ page }) => {
  const errors = await open(page, "?view=desk&plaid&fail-refresh");
  const monitor = page.getByRole("region", { name: "Plaid monitoring" });
  await expect(monitor).toContainText("Could not load readiness");
  await expect(monitor.getByRole("article")).toHaveCount(0);
  await monitor.getByRole("button", { name: "Refresh status" }).click();
  await expect(monitor.getByRole("article")).toHaveCount(4);
  expect(errors).toEqual([]);
});

test("the desk's home is the intake files and what happened on them", async ({ page }, info) => {
  const errors = await open(page, "?view=desk");
  await expect(page.getByRole("heading", { name: "Good morning, Franco." })).toBeVisible();
  await expect(page.getByText("14 files in flight · 3 need attention · 3 new this week")).toBeVisible();

  // Deal economics leads the page: straight under the greeting, above the file counts.
  const economics = page.getByRole("region", { name: "Pipeline value and projected earnings" });
  await expect(economics).toContainText("Deal economics");
  await expect(economics).toContainText("Requested");
  const order = await page.evaluate(() => {
    const strip = document.querySelector(".pipeline-economics");
    const tiles = document.querySelector('[aria-label="Files at a glance"]');
    return {
      afterHead: strip?.previousElementSibling?.classList.contains("pagehead") ?? false,
      beforeTiles: Boolean(strip && tiles && strip.compareDocumentPosition(tiles) & Node.DOCUMENT_POSITION_FOLLOWING),
      gap: strip && tiles ? Math.round(tiles.getBoundingClientRect().top - strip.getBoundingClientRect().bottom) : -1,
    };
  });
  expect(order.afterHead).toBe(true);
  expect(order.beforeTiles).toBe(true);
  expect(order.gap).toBeGreaterThan(0);

  const tiles = page.getByRole("region", { name: "Files at a glance" });
  await expect(tiles).toContainText("Active files14");
  await expect(tiles).toContainText("New this week3");
  await expect(tiles).toContainText("Need attention3");
  await expect(tiles).toContainText("No documents yet5");
  await expect(tiles).toContainText("AI suggestions3Waiting for a decision on open files");
  // Every file has its client, so the page says nothing about it.
  await expect(tiles).not.toContainText("Without a client");

  // Where files stand, in the underwriting lifecycle's own labels and order.
  const stages = page.locator(".panel", { hasText: "Where files stand" });
  for (const label of ["Submitted", "Collecting docs", "In underwriting", "Term sheet provided", "Approved", "Closed / funded"]) await expect(stages).toContainText(label);

  // The files that moved most recently: each opens its file and names its client.
  const motion = page.locator(".panel", { hasText: "Files in motion" });
  await expect(motion.getByRole("link", { name: "Harbor Auto Detail LLC", exact: true })).toHaveAttribute("href", "/files/a");
  await expect(motion.getByRole("link", { name: "Dana Ruiz", exact: true })).toHaveAttribute("href", "/clients/client-a");
  // A rescue an attorney sent in belongs to the owner, not to the attorney on the form.
  await expect(motion.getByRole("link", { name: "Marcus Hale", exact: true })).toHaveAttribute("href", "/clients/client-owner");
  await expect(motion).not.toContainText("Lena Park");
  await expect(motion).toContainText("Not linked yet");
  await expect(motion).toContainText("3 new since you looked");
  await expect(motion).toContainText("2 still needed");
  await expect(motion.getByRole("link", { name: /Open SMS for Harbor Auto Detail LLC/ })).toHaveAttribute("href", "/files/a?section=communications&channel=client");

  await expectNoSpill(page);
  await shot(page, "desk", info.project.name);

  // What happened, with the file and the client each line belongs to.
  const feed = page.locator(".panel", { hasText: "What happened on the files" });
  await expect(feed).toContainText("Bank statement received: October operating account");
  await expect(feed.getByRole("link", { name: "Harbor Auto Detail LLC" }).first()).toHaveAttribute("href", "/files/a?section=documents");
  await expect(feed.getByRole("link", { name: "Marcus Hale" }).first()).toHaveAttribute("href", "/clients/client-owner");
  await feed.getByRole("button", { name: "Messages" }).click();
  await expect(feed).toContainText("Dana Ruiz sent a message");
  await expect(feed).not.toContainText("Bank statement received");
  // A file whose debts have paid down says so under Status, and opens on its Financials tab.
  await feed.getByRole("button", { name: "Status" }).click();
  await expect(feed).toContainText("Debts have paid down enough for another look");
  await expect(feed).toContainText("Qualified Commercial");
  const paydownLine = feed.locator("div").filter({ has: page.getByText("Debts have paid down enough for another look", { exact: true }) }).last();
  await expect(paydownLine.getByRole("link", { name: "Northside Bakery & Catering Company of Greater Las Vegas" })).toHaveAttribute("href", "/files/b?section=financials");
  // Any other status line still opens the file's timeline, the same file's included.
  await expect(feed.getByRole("link", { name: "Northside Bakery & Catering Company of Greater Las Vegas" }).first()).toHaveAttribute("href", "/files/b?section=timeline");
  await expect(feed.getByRole("link", { name: "Hale Holdings LLC" })).toHaveAttribute("href", "/files/c?section=timeline");
  await feed.getByRole("button", { name: "All", exact: true }).click();
  await expect(feed.getByRole("button", { name: "Show more" })).toBeVisible();
  await feed.getByRole("button", { name: "Show more" }).click();
  await expect(feed).toContainText("Document received 22");

  // Capital readiness counts the file being worked, not the lost one.
  const readiness = page.getByRole("region", { name: "Capital Readiness overview" });
  await expect(readiness).toContainText("Across 1 loaded file");
  await expect(readiness).toContainText("Critical blockers1");
  await expect(readiness).toContainText("Overdue milestones0");

  // The stalled-file queue is still the desk's queue.
  await expect(page.getByText("Needs attention today")).toBeVisible();
  await expect(page.locator("#desk-attention")).toContainText("Sunrise Equipment Rental");

  // What the page no longer carries.
  for (const gone of ["Field Desk", "market rates", "Elara · pending approval", "By vertical", "Funding band"]) await expect(page.locator("#root")).not.toContainText(gone);
  await expect(page.locator('#root a[href*="ai-inbox"]')).toHaveCount(0);

  await expectNoSpill(page);
  expect(errors).toEqual([]);
});

test("an AI suggestion is answered on the dashboard, and only by someone who may", async ({ page }) => {
  const errors = await open(page, "?view=desk");
  const panel = page.locator("#ai-suggestions");
  await expect(panel).toContainText("3 waiting for a decision");
  await expect(panel.getByRole("link", { name: "Harbor Auto Detail LLC" }).first()).toHaveAttribute("href", "/files/a");
  // Addressed to the desk: approve or dismiss. Addressed to the client: dismiss only.
  await expect(panel.getByRole("button", { name: "Approve" })).toHaveCount(2);
  await expect(panel.getByRole("button", { name: "Dismiss" })).toHaveCount(3);

  await panel.getByRole("button", { name: "Ask for the 2025 business tax return" }).click();
  await expect(panel).toContainText("The file has the 2024 return only");
  await panel.getByRole("button", { name: "Approve" }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Nothing is sent to the client by approving it");
  await dialog.getByRole("button", { name: "Approve" }).click();
  await expect(panel).toContainText("Approved “Ask for the 2025 business tax return”.");
  await expect(panel).toContainText("2 waiting for a decision");
  expect(await page.evaluate(() => (window as unknown as { __fx: { decided: unknown[] } }).__fx.decided)).toEqual([{ bucketId: "bucket-a", itemId: "s1", status: "approved" }]);
  expect(errors).toEqual([]);
});

test("underwriting reads the suggestions without deciding them", async ({ page }) => {
  await open(page, "?view=desk&underwriter");
  const panel = page.locator("#ai-suggestions");
  await expect(panel).toContainText("Ask for the 2025 business tax return");
  await expect(panel.getByRole("button", { name: "Approve" })).toHaveCount(0);
  await expect(panel.getByRole("button", { name: "Dismiss" })).toHaveCount(0);
  // Only a super admin opens a file from here.
  await expect(page.getByRole("link", { name: "New file" })).toHaveCount(0);
});

test("a file with no client says so until the repair reaches it", async ({ page }, info) => {
  await open(page, "?view=desk&unlinked");
  const tiles = page.getByRole("region", { name: "Files at a glance" });
  await expect(tiles).toContainText("Without a client2");
  await expect(tiles).toContainText("within 30 minutes");
  await expectNoSpill(page);
  await shot(page, "desk-unlinked", info.project.name);
});

test("the desk lists the files whose debts have paid down", async ({ page }, info) => {
  const errors = await open(page, "?view=desk");
  const panel = page.locator("#debt-paydowns");
  await expect(panel).toContainText("Paydowns worth another look");
  await expect(panel).toContainText("Worked out once a week from each file's debt schedule. Last on Nov 29. 1 new this week.");
  const rows = panel.locator(".paydown-row");
  await expect(rows).toHaveCount(2);

  // The file that stands out comes first, with what stands out and where its balances are today.
  await expect(rows.nth(0).getByRole("link", { name: "Harbor Auto Detail LLC", exact: true })).toHaveAttribute("href", "/files/a");
  await expect(rows.nth(0)).toContainText("Worth another look");
  // It began to stand out within the last week: the notice the desk got was about this file.
  await expect(rows.nth(0)).toContainText("New this week");
  await expect(rows.nth(0)).toContainText("Northline Capital should be paid off by now");
  await expect(rows.nth(0)).toContainText("Stated $310,000 (from Sep 1, 2026) · about $229,500 today · $10,500 a month should have stopped · standing out since Nov 22, 2026");
  const plan = rows.nth(0).getByRole("link", { name: "Coverage plan", exact: true });
  await expect(plan).toHaveAttribute("href", "/files/a/workspace?tool=coverage");
  await expect(plan).toHaveAttribute("target", "_blank");

  // A closed file is listed too, and says it is closed.
  await expect(rows.nth(1)).toContainText("Sunrise Equipment Rental");
  await expect(rows.nth(1)).toContainText("A debt is about to finish");
  await expect(rows.nth(1)).toContainText("Closed file");
  await expect(rows.nth(1)).not.toContainText("standing out since");
  await expect(rows.nth(1)).not.toContainText("New this week");

  await panel.getByRole("button", { name: "Update now", exact: true }).click();
  await expect(panel).toContainText("Last on Dec 1.");
  expect(await page.evaluate(() => (window as unknown as { __fx: { refreshed: number } }).__fx.refreshed)).toBe(1);
  await expectNoSpill(page);
  await panel.scrollIntoViewIfNeeded();
  await shot(page, "desk-paydowns", info.project.name);
  expect(errors).toEqual([]);
});

test("a notice about several files lands on the list of paydowns and stays there", async ({ page }) => {
  // The notice's link is the desk's address with the panel's own anchor.
  const errors = await open(page, "?view=desk#debt-paydowns");
  const panel = page.locator("#debt-paydowns");
  const settle = () => page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  const grow = (height: number) => page.evaluate((px) => {
    // The desk above the panel is still loading: everything under it moves down.
    const spacer = document.getElementById("late") ?? document.getElementById("scroller")!.insertBefore(Object.assign(document.createElement("div"), { id: "late" }), document.getElementById("root"));
    spacer.style.height = `${px}px`;
    document.body.append(document.createElement("i"));
  }, height);
  await expect(panel).toContainText("Harbor Auto Detail LLC");
  await expect(panel).toBeInViewport();
  await grow(2400);
  await settle();
  await expect(panel).toBeInViewport();
  // A key press (or a wheel, a click, a touch) hands the page back: the person goes to the top,
  // the desk keeps changing, and nothing pulls the page back to the panel.
  await page.keyboard.press("Shift");
  await page.evaluate(() => { for (const scroller of [document.scrollingElement, document.getElementById("scroller")]) if (scroller) scroller.scrollTop = 0; });
  await grow(2500);
  await settle();
  await expect(panel).not.toBeInViewport();
  expect(errors).toEqual([]);
});

test("the desk opened without the anchor is left where it is", async ({ page }) => {
  await open(page, "?view=desk");
  const panel = page.locator("#debt-paydowns");
  await expect(panel).toContainText("Harbor Auto Detail LLC");
  expect(await page.evaluate(() => (document.scrollingElement?.scrollTop ?? 0) + (document.getElementById("scroller")?.scrollTop ?? 0))).toBe(0);
});

test("a desk with nothing on it says so plainly", async ({ page }, info) => {
  const errors = await open(page, "?view=desk&quiet");
  await expect(page.getByText("0 files in flight · 0 need attention · 0 new this week")).toBeVisible();
  await expect(page.getByText("No active files")).toBeVisible();
  await expect(page.getByText("Nothing yet", { exact: true })).toBeVisible();
  await expect(page.getByText("Nothing is waiting")).toBeVisible();
  // The empty queue says how suggestions leave it without a decision.
  await expect(page.locator("#ai-suggestions")).toContainText("A file that is lost, denied or archived takes its suggestions with it, and one left unanswered for 90 days closes on its own.");
  await expect(page.getByText("Nothing is scheduled today.")).toBeVisible();
  // No file's debts stand out: the panel says what would put one here.
  await expect(page.locator("#debt-paydowns")).toContainText("No file stands out yet");
  await expect(page.locator("#debt-paydowns")).toContainText("an advance is 50% repaid, a debt should be paid off by now or finishes within 60 days, or its balances are down 20% since they were stated");
  await expectNoSpill(page);
  await shot(page, "desk-quiet", info.project.name);
  expect(errors).toEqual([]);
});

test("a client reads back as their files and their messages", async ({ page }, info) => {
  const errors = await open(page, "?view=client");
  const files = page.locator("#client-files");
  await expect(files).toContainText("1 open · 1 closed or archived");
  await expect(files.getByRole("link", { name: "Harbor Auto Detail LLC" }).first()).toHaveAttribute("href", "/files/a");
  await expect(files).toContainText("In underwriting");
  await expect(files).toContainText("Denied");
  await expect(files).toContainText("9 documents");
  await expect(files).toContainText("2 still needed");
  await expect(files).toContainText("$250,000");

  const messages = page.locator("#client-messages");
  await expect(messages.getByRole("button", { name: /All 6/ })).toBeVisible();
  await expect(messages).toContainText("From dana@harborautodetail.example");
  await expect(messages).toContainText("Attached are the October statements.");
  // A text that never went shows why.
  await expect(messages).toContainText("No transactional SMS consent on file for this number.");
  await messages.getByRole("button", { name: /Texts 3/ }).click();
  await expect(messages).toContainText("Got it, uploading tonight");
  await expect(messages).not.toContainText("Two documents still needed");
  await messages.getByRole("button", { name: /Email 3/ }).click();
  await expect(messages).toContainText("Opened");

  // Only the email this viewer may read offers to open it; the body comes from the log.
  await expect(messages.getByRole("button", { name: "Read the email" })).toHaveCount(1);
  await messages.getByRole("button", { name: "Read the email" }).click();
  const drawer = page.getByRole("dialog");
  await expect(drawer).toContainText("Two items are still open on your file");
  await expect(drawer).toContainText("Codes removed");
  await drawer.getByRole("button", { name: "Close" }).last().click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await messages.getByRole("button", { name: /All 6/ }).click();
  await expectNoSpill(page);
  await shot(page, "client", info.project.name);
  expect(errors).toEqual([]);
});

test("a file shows its own suggestions and nobody else's", async ({ page }, info) => {
  const errors = await open(page, "?view=file");
  const panel = page.locator(".panel", { hasText: "AI suggestions" });
  await expect(panel).toContainText("2 waiting for a decision");
  await expect(panel).toContainText("Ask for the 2025 business tax return");
  await expect(panel).not.toContainText("Remind the client about the debt schedule");
  // On the file itself there is no need to name the file again.
  await expect(panel.getByRole("link", { name: "Harbor Auto Detail LLC" })).toHaveCount(0);
  await expectNoSpill(page);
  await shot(page, "file-suggestions", info.project.name);
  expect(errors).toEqual([]);
});
