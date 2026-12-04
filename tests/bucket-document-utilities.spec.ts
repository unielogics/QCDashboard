import { expect, test, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import { mkdir, mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

// Real bucket workspace, document history, legacy deal-documents wrapper and
// shared-file pages. Only auth/network and the separately-tested PDF reader
// are synthetic; no real bucket, recipient or stored file is touched.
const ORIGIN = "https://bucket-utilities.test";
let script: Buffer, css: Buffer;

test.beforeAll(async () => {
  const root = process.cwd(), require = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(require.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const directory = await mkdtemp(path.join(os.tmpdir(), "qc-bucket-utilities-"));
  const mocks: Record<string, string> = {
    "next/navigation": "const params=new URLSearchParams(location.search);export const useSearchParams=()=>params;export const useRouter=()=>({push:p=>window.events.push(['navigate',p])});export const useParams=()=>({token:'sample-token'});",
    "@/lib/consoleAuth": "export const isVisualQa=false;const getToken=async()=>'synthetic-token';export const useConsoleAuth=()=>({getToken});",
    "@/hooks/useApi": "export const useCurrentUser=()=>({data:{id:'operator',name:'Example operator',role:'super_admin'},isLoading:false});export const useBucketIntakeLinks=()=>({data:[]});export const useUnifiedOperatorFiles=()=>({data:{items:[]}});export const useAuthedApi=()=>window.fixtureApi;export const useDocuments=()=>({data:window.dealDocuments,isLoading:false});export const useDocumentsForClient=()=>({data:[],isLoading:false});export const useDocumentsAnalysis=()=>({data:null});",
    "@/lib/api": "export const apiBase=location.origin;export const api=(...args)=>window.fixtureApi(...args);export class ApiError extends Error{constructor(status,detail){super(detail);this.status=status;this.detail=detail}};",
    "@/lib/safeOpen": "export const openSignedUrl=url=>{window.events.push(['open-url',url]);return!!url};",
    "@/components/operator/UnifiedOperator": "export const BucketIntakeLinkDrawer=()=>null;",
    "@/components/email/EmailComposer": "export const EmailComposer=()=>null;",
    "@/components/buckets/BucketFileReviewPanel": "import{useEffect,useState}from'react';import{Drawer}from'@/components/ds/Drawer';export const BucketFileReviewPanel=props=>{const[file,setFile]=useState(props.file);useEffect(()=>{if(!props.file)props.loadReview().then(result=>setFile(result.file))},[]);return<Drawer open title='Synthetic file reader' onClose={props.onClose}><p>{file?.file_name}</p><button onClick={props.onClose}>Close reader</button></Drawer>};",
  };
  for (const name of ["ClientOfferInbox", "ClientPaymentsPanel"]) mocks[`@/components/client/${name}`] = `export const ${name}=()=>null;`;
  for (const name of ["RoomActions", "MerchantOfferCard", "PrecallChecklist", "RoomPinSetup", "SecureSsnPanel", "RoomTimeline", "RoomUseOfFunds", "RoomCollectionTasks", "RoomApplicationForm", "McaRoomReview"]) mocks[`@/components/room/${name}`] = `export const ${name}=()=>null;`;
  await esbuild.build({ stdin: { resolveDir: root, loader: "tsx", contents: String.raw`
    import React from 'react';import{createRoot}from'react-dom/client';import{QueryClient,QueryClientProvider}from'@tanstack/react-query';
    import BucketWorkspace from '@/components/buckets/BucketWorkspace';import{DocumentVersionControl}from'@/components/documents/DocumentVersionControl';import{DocumentsTab}from'@/app/deals/[id]/tabs/DocumentsTab';import PublicShare from '@/app/buckets/public-share/[token]/page';import Share from '@/app/buckets/share/[token]/page';import Request from '@/app/buckets/request/[token]/page';import{ConfirmationProvider}from'@/components/design-system/ConfirmationProvider';
    const query=new URLSearchParams(location.search),mode=query.get('mode')||'bucket';window.events=[];window.calls=[];
    const file=(id,name,extra={})=>({id,file_name:name,content_type:'application/pdf',size_bytes:1200,status:'uploaded',uploaded_by_name:'Example client',created_at:'2026-12-01T12:00:00Z',document_family_id:'family-'+id,document_version_number:1,document_version_status:'current',...extra});
    const original=file('original','Business statement.pdf'),protectedFile=file('protected','ACH proof.pdf',{retention_class:'ach_authorization_proof',legal_hold:true}),removed=file('removed','Old statement.pdf',{deleted_at:'2026-12-02T12:00:00Z',delete_storage_status:'retained_soft_delete'}),unrecoverable=file('old','Historical missing file.pdf',{deleted_at:'2026-12-02T12:00:00Z',delete_storage_status:'legacy_deleted'});
    let active=[original,protectedFile],deleted=[removed,unrecoverable];
    const current=file('version-two','Business statement v2.pdf',{document_family_id:'family-original',document_version_number:2});
    const history={document_family_id:'family-original',current_file_id:'version-two',latest_file_id:'version-two',can_upload_new_version:!query.has('readonly'),versions:[{...original,document_version_status:'superseded'},{...current,can_download:!query.has('no-download')}]};
    window.dealDocuments=[{...original,id:'legacy',loan_id:'loan-one',name:'Business statement',category:'financials',s3_key:'synthetic/current',document_latest_version_number:2}];
    const detail=()=>({id:'bucket-one',name:'Example file room',bucket_type:'business',client_name:'Example business',purpose:'Synthetic browser review',status:'active',created_at:'2026-11-01T12:00:00Z',requested_documents:[],files:active,shares:[],vendor_access:[],public_shares:[],notes:[],activity:[],upload_links:[],...(query.has('archived')?{archived_at:'2026-12-02T12:00:00Z'}:{})});
    window.fixtureApi=async(p,o={})=>{const method=o.method||'GET';window.calls.push([method,p,o.body?JSON.parse(o.body):null]);
      if(p==='/buckets/templates'||p==='/buckets/admin/vendors')return[];
      if(p==='/buckets/admin/bucket-one')return structuredClone(detail());if(p.endsWith('/deleted-files'))return structuredClone(deleted);if(p.includes('/activity?'))return{items:[],total:0};
      if(p.endsWith('/versions'))return structuredClone(history);
      if(p.endsWith('/review'))return{file:original,annotations:[]};
      if(p.includes('/url?')||p.includes('/versions/')&&p.endsWith('/download'))return{url:'https://files.example.test/'+p};
      if(method==='DELETE'&&p.endsWith('/files/original')){active=active.filter(f=>f.id!=='original');deleted.push({...original,deleted_at:'2026-12-03T12:00:00Z',delete_storage_status:'retained_soft_delete'});return{};}
      if(method==='POST'&&p.endsWith('/files/removed/restore')){deleted=deleted.filter(f=>f.id!=='removed');active.push({...removed,deleted_at:null});return removed;}
      throw Error('Unexpected synthetic API '+method+' '+p);
    };
    const service={load:async()=>{window.events.push(['load-history']);return structuredClone(history)},url:async(id,download)=>{window.events.push(['version-url',id,download]);return'https://files.example.test/'+id},upload:async input=>{window.events.push(['upload',input.previous.id,input.previous.document_version_number,input.file.name]);return{document_version_status:'pending'}}};
    const sharedFile={...original,preview_url:'https://files.example.test/preview'},canDownload=!query.has('no-download'),deliveryOnly=query.has('delivery-only');
    window.fetch=async(url,o={})=>{const p=new URL(url,location.origin).pathname;window.calls.push([o.method||'GET',p,o.body?JSON.parse(o.body):null]);
      if(mode==='request')return new Response(JSON.stringify({room_kind:'basic',bucket:{name:'Example document request'},recipient_name:'Example client',requires_passcode:true,status:'active',passcode_needs_setup:false,allow_notes:true,requested_documents:[{id:'profit-loss',name:'Profit and loss',required:true,status:'pending'}],files:[]}),{status:200,headers:{'Content-Type':'application/json'}});
      if(p.endsWith('/download')){await new Promise(resolve=>window.finishDownload=resolve);return new Response(JSON.stringify({url:'https://files.example.test/download'}),{status:200,headers:{'Content-Type':'application/json'}})}
      const body=p.endsWith('/access')||p.includes('/public-share/')?{bucket:{name:'Example shared room'},share:{recipient_name:'Example client',can_download:canDownload,can_add_notes:false,file_delivery_only:deliveryOnly},files:[sharedFile],notes:[]}:{bucket:{name:'Example shared room'},recipient_name:'Example client',can_download:canDownload,can_add_notes:false,file_delivery_only:deliveryOnly};
      return new Response(JSON.stringify(body),{status:200,headers:{'Content-Type':'application/json'}});
    };
    const client=new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}});
    createRoot(document.getElementById('root')).render(<QueryClientProvider client={client}><ConfirmationProvider><main className='app'>{mode==='versions'?<DocumentVersionControl file={query.has('managed')?{...original,managed_financial_form_history:true}:current} service={service} readOnly={query.has('readonly')} onChanged={()=>window.events.push(['changed'])}/>:mode==='legacy'?<DocumentsTab clientId='client-one' loanId='loan-one'/>:mode==='public'?<PublicShare/>:mode==='share'?<Share/>:mode==='request'?<Request/>:<BucketWorkspace embeddedBucketId='bucket-one'/>}</main></ConfirmationProvider></QueryClientProvider>);
  ` }, outfile: path.join(directory, "app.js"), bundle: true, platform: "browser", format: "iife", jsx: "automatic", nodePaths: [path.join(root, "node_modules")], alias: { "@": path.join(root, "src") }, define: { "process.env": JSON.stringify({ NODE_ENV: "development" }) }, loader: { ".module.css": "local-css" }, logLevel: "silent", plugins: [{ name: "synthetic-services", setup(build: { onResolve: (options: { filter: RegExp }, callback: (args: { path: string }) => unknown) => void; onLoad: (options: { filter: RegExp; namespace: string }, callback: (args: { path: string }) => unknown) => void }) { build.onResolve({ filter: /.*/ }, args => args.path in mocks ? { path: args.path, namespace: "fixture" } : undefined); build.onLoad({ filter: /.*/, namespace: "fixture" }, args => ({ contents: mocks[args.path], loader: "tsx", resolveDir: root })); } }] });
  script = await readFile(path.join(directory, "app.js"));
  const config = require("tailwindcss/loadConfig")(path.join(root, "tailwind.config.ts"));
  const globals = (await require("postcss")([require("tailwindcss")({ ...config, content: [path.join(root, "src/**/*.{ts,tsx}")] })]).process(await readFile(path.join(root, "src/app/globals.css"), "utf8"), { from: path.join(root, "src/app/globals.css") })).css;
  css = Buffer.from([globals, await readFile(path.join(root, "src/app/app-extras.css"), "utf8"), await readFile(path.join(directory, "app.css"), "utf8")].join("\n"));
});

async function open(page: Page, query = "") {
  const errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
  await page.route(`${ORIGIN}/**`, route => {
    const p = new URL(route.request().url()).pathname;
    return route.fulfill(p === "/app.js" ? { contentType: "text/javascript", body: script } : p === "/app.css" ? { contentType: "text/css", body: css } : { contentType: "text/html", body: '<!doctype html><html><head><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/app.css"><style>.app{display:block;padding:20px;min-height:100vh}</style></head><body><div id="root"></div><script src="/app.js"></script></body></html>' });
  });
  await page.goto(`${ORIGIN}/?${query}`);
  return errors;
}
async function icon(page: Page, name: string) {
  const button = page.locator(".action-icon").getByRole("button", { name, exact: true }); await expect(button).toBeVisible();
  await expect(button).toHaveText(""); await expect(button.locator("svg")).toHaveCount(1);
  const box = await button.boundingBox(); expect(box!.width).toBeGreaterThanOrEqual(page.viewportSize()!.width < 600 ? 44 : 32); expect(box!.height).toBeGreaterThanOrEqual(page.viewportSize()!.width < 600 ? 44 : 32);
  return button;
}
async function capture(page: Page, name: string, project: string) {
  const directory = process.env.QC_UTILITY_SHOT_DIR; if (!directory) return;
  await mkdir(directory, { recursive: true }); await page.screenshot({ path: path.join(directory, `${name}-${project}.png`), fullPage: true });
}

test("bucket utilities keep file identities, protected reasons, keyboard tooltips and explicit removal confirmation", async ({ page }, info) => {
  const errors = await open(page); await icon(page, "Add files");
  const chooser = page.waitForEvent("filechooser"); await page.getByRole("button", { name: "Add files", exact: true }).click(); await (await chooser).setFiles([]);
  await (await icon(page, "Preview Business statement.pdf")).click(); await expect(page.getByRole("dialog", { name: "Synthetic file reader", exact: true })).toContainText("Business statement.pdf"); await page.getByRole("button", { name: "Close reader", exact: true }).click();
  const download = await icon(page, "Download Business statement.pdf"); await download.focus(); await expect(page.getByRole("tooltip")).toHaveText("Download Business statement.pdf"); await page.keyboard.press("Escape"); await expect(page.getByRole("tooltip")).toHaveCount(0);
  await download.click(); await expect.poll(() => page.evaluate(() => (window as unknown as { events: unknown[] }).events)).toContainEqual(["open-url", "https://files.example.test//buckets/admin/bucket-one/files/original/url?download=true"]);
  const blocked = await icon(page, "Remove ACH proof.pdf"); await expect(blocked).toBeDisabled(); await blocked.locator("..").hover(); await expect(page.getByRole("tooltip")).toContainText("legal hold"); await expect(page.getByText("Legal hold", { exact: true })).toBeVisible();
  await icon(page, "Versions of Business statement.pdf"); await capture(page, "bucket-utilities", info.project.name);
  await (await icon(page, "Remove Business statement.pdf")).click(); const confirmation = page.getByRole("dialog", { name: "Review before running", exact: true }); await expect(confirmation).toContainText("It does not erase the stored document");
  await expect(confirmation.getByRole("button", { name: "Remove from active evidence", exact: true })).toHaveText("Remove from active evidence");
  await confirmation.getByRole("button", { name: "Cancel", exact: true }).click(); expect(await page.evaluate(() => (window as unknown as { calls: Array<[string, string]> }).calls.filter(([method]) => method === "DELETE"))).toEqual([]);
  await page.getByRole("button", { name: "Remove Business statement.pdf", exact: true }).click(); await confirmation.getByRole("button", { name: "Remove from active evidence", exact: true }).click(); await expect(page.getByRole("button", { name: "Remove Business statement.pdf", exact: true })).toHaveCount(0); expect(errors).toEqual([]);
});

test("archived bucket still allows retained previews and downloads while mutating utilities remain absent", async ({ page }) => {
  const errors = await open(page, "archived"); await icon(page, "Preview Business statement.pdf"); await icon(page, "Download Business statement.pdf");
  for (const name of ["Add files", "Remove Business statement.pdf", "Create no-login share link", "Create public link, no login or code"]) await expect(page.getByRole("button", { name, exact: true })).toHaveCount(0);
  await (await icon(page, "Versions of Business statement.pdf")).click(); await expect(page.getByRole("button", { name: "Upload new version", exact: true })).toHaveCount(0); expect(errors).toEqual([]);
});

test("removed-file history keeps recovery eligibility and restore exact file ID", async ({ page }) => {
  const errors = await open(page); await (await icon(page, "Show removed files (2)")).click(); await expect(page.getByRole("button", { name: "Hide removed files", exact: true })).toHaveAttribute("aria-expanded", "true");
  const unavailable = await icon(page, "Restore Historical missing file.pdf"); await expect(unavailable).toBeDisabled(); await unavailable.locator("..").focus(); await expect(page.getByRole("tooltip", { name: /stored bytes were removed/ })).toBeVisible();
  await (await icon(page, "Restore Old statement.pdf")).click(); await expect(page.getByRole("button", { name: "Preview Old statement.pdf", exact: true })).toHaveCount(2); await expect.poll(() => page.evaluate(() => (window as unknown as { calls: Array<[string, string]> }).calls.filter(([method]) => method === "POST"))).toEqual([["POST", "/buckets/admin/bucket-one/files/removed/restore", null]]); expect(errors).toEqual([]);
});

test("version icons preserve immutable IDs, upload controls and filename/current status", async ({ page }, info) => {
  const errors = await open(page, "mode=versions"); await expect(page.getByText("v2 · Current", { exact: true })).toBeVisible();
  await (await icon(page, "Versions of Business statement v2.pdf")).click(); const drawer = page.getByRole("dialog", { name: "Document versions", exact: true }); await expect(drawer).toContainText("Latest upload");
  await (await icon(page, "Download Business statement.pdf version 1")).click(); await expect.poll(() => page.evaluate(() => (window as unknown as { events: unknown[] }).events)).toContainEqual(["version-url", "original", true]);
  await (await icon(page, "Preview Business statement v2.pdf version 2")).click(); await expect.poll(() => page.evaluate(() => (window as unknown as { events: unknown[] }).events)).toContainEqual(["version-url", "version-two", false]);
  await drawer.getByLabel("New document version", { exact: true }).setInputFiles({ name: "Corrected statement.pdf", mimeType: "application/pdf", buffer: Buffer.from("synthetic") });
  const upload = drawer.getByRole("button", { name: "Upload new version", exact: true }); await expect(upload).toHaveText("Upload new version"); await upload.click(); await expect.poll(() => page.evaluate(() => (window as unknown as { events: unknown[] }).events)).toContainEqual(["upload", "version-two", 2, "Corrected statement.pdf"]); await capture(page, "document-history-utilities", info.project.name); expect(errors).toEqual([]);
});

test("read-only and managed history retain their original permissions and explanation", async ({ page }) => {
  const errors = await open(page, "mode=versions&readonly&no-download"); await (await icon(page, "Versions of Business statement v2.pdf")).click(); await expect(page.getByRole("button", { name: "Upload new version", exact: true })).toHaveCount(0); await expect(page.getByRole("button", { name: "Download Business statement v2.pdf version 2", exact: true })).toHaveCount(0); await expect(page.getByText(/This document is read only here/)).toBeVisible();
  await page.goto(`${ORIGIN}/?mode=versions&managed`); await expect(page.getByText("Managed in financial form History", { exact: true })).toBeVisible(); await expect(page.getByRole("button", { name: /^Versions of/ })).toHaveCount(0); expect(errors).toEqual([]);
});

test("legacy deal documents inherit the same accessible version history action", async ({ page }) => {
  const errors = await open(page, "mode=legacy"); await (await icon(page, "Versions of Business statement.pdf")).click(); await expect(page.getByRole("dialog", { name: "Document versions", exact: true })).toBeVisible(); await (await icon(page, "Download Business statement.pdf version 1")).click(); await expect.poll(() => page.evaluate(() => (window as unknown as { calls: unknown[] }).calls)).toContainEqual(["GET", "/documents/legacy/versions/original/download", null]); expect(errors).toEqual([]);
});

test("request-room add-file icon preserves the exact task and queued-file removal on mobile and desktop", async ({ page }, info) => {
  const errors = await open(page, "mode=request"); await page.getByLabel("Room PIN", { exact: true }).fill("123456"); await page.getByRole("button", { name: "Open application room", exact: true }).click();
  await page.getByRole("navigation", { name: "Application room sections", exact: true }).getByRole("button", { name: /^To-do/ }).click();
  const add = await icon(page, "Add file for Profit and loss"), row = page.locator(".application-room-todo-list article").filter({ has: add });
  const [actionBox, rowBox] = await Promise.all([add.boundingBox(), row.boundingBox()]); expect(actionBox!.x - rowBox!.x).toBeGreaterThan(40);
  await capture(page, "request-room-utilities", info.project.name); await add.click(); await expect(page.getByText("Adding files to Profit and loss", { exact: true })).toBeVisible();
  await page.locator('input[type="file"]').setInputFiles({ name: "Current profit loss.csv", mimeType: "text/csv", buffer: Buffer.from("Month,Income\nDecember,1000") });
  await expect(page.locator(".application-room-queue select")).toHaveValue("profit-loss");
  const transfer = await page.evaluateHandle(() => { const data = new DataTransfer(); data.items.add(new File(["Supplemental statement"], "Additional supporting.csv", { type: "text/csv" })); return data; });
  await page.getByRole("button", { name: /Drop files here or click to browse/ }).dispatchEvent("drop", { dataTransfer: transfer }); await transfer.dispose();
  await expect(page.locator(".application-room-queue select")).toHaveCount(2); await (await icon(page, "Remove Current profit loss.csv")).click();
  await expect(page.locator(".application-room-queue")).not.toContainText("Current profit loss.csv"); await expect(page.locator(".application-room-queue")).toContainText("Additional supporting.csv"); await expect(page.locator(".application-room-queue select")).toHaveValue("profit-loss");
  await (await icon(page, "Remove Additional supporting.csv")).click(); await expect(page.locator(".application-room-queue")).toHaveCount(0);
  expect((await page.evaluate(() => (window as unknown as { calls: Array<[string, string]> }).calls)).some(([, request]) => /upload-init|complete/.test(request))).toBe(false); expect(errors).toEqual([]);
});

for (const mode of ["public", "share"]) test(`${mode} file icons preserve access/download gates and busy duplicate prevention`, async ({ page }) => {
  const errors = await open(page, `mode=${mode}&delivery-only`);
  if (mode === "share") { await page.getByRole("textbox", { name: "Access code", exact: true }).fill("123456"); await page.getByRole("button", { name: "Open coverage plan", exact: true }).click(); }
  const download = await icon(page, "Download Business statement.pdf"); await icon(page, "Preview Business statement.pdf"); await download.click(); await expect(download).toBeDisabled(); await expect(download).toHaveAttribute("aria-busy", "true");
  await page.evaluate(() => (window as unknown as { finishDownload: () => void }).finishDownload()); await expect(download).toBeEnabled(); await expect.poll(() => page.evaluate(() => (window as unknown as { events: unknown[] }).events)).toContainEqual(["open-url", "https://files.example.test/download"]);
  if (mode === "share") { await expect(page.getByRole("heading", { name: "Shared notes", exact: true })).toHaveCount(0); await expect(page.getByRole("heading", { name: "Your coverage plan PDF", exact: true })).toBeVisible(); }
  await page.goto(`${ORIGIN}/?mode=${mode}&no-download`);
  if (mode === "share") { await page.getByRole("textbox", { name: "Access code", exact: true }).fill("123456"); await page.getByRole("button", { name: "Open file room", exact: true }).click(); }
  await expect(page.getByText("Download disabled", { exact: true })).toBeVisible(); await expect(page.getByRole("button", { name: "Download Business statement.pdf", exact: true })).toHaveCount(0); await icon(page, "Preview Business statement.pdf"); expect(errors).toEqual([]);
});
