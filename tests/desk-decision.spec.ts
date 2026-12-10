import { expect, test, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import { mkdtemp, mkdir, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

// The real underwriting flow, delivery history, decision drawer and closing panels. The API is a stand-in
// that lives in the page and keeps state the way the real one does. Every person and business is made up.
const ORIGIN = "https://desk-decision.test";
let script: Buffer, css: Buffer;

test.beforeAll(async () => {
  const root = process.cwd(), require = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(require.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const directory = await mkdtemp(path.join(os.tmpdir(), "qc-desk-decision-"));
  const mocks: Record<string, string> = {
    "@/hooks/useApi": `import{useQuery,useMutation,useQueryClient}from'@tanstack/react-query';const call=(...args)=>window.fixtureApi(...args);
      export const useCurrentUser=()=>({authScope:'session:qa',data:{id:'qa',role:'loan_exec'}});export const useAuthedApi=()=>call;
      export const useClosingStipulations=(id,enabled=true)=>useQuery({queryKey:['closing-stipulations',id],queryFn:()=>call('/application-profiles/'+id+'/closing-stipulations'),enabled});
      const write=(id,path,method)=>{const q=useQueryClient();return useMutation({mutationFn:items=>call('/application-profiles/'+id+path,{method,body:JSON.stringify({items})}),onSuccess:block=>q.setQueriesData({queryKey:['closing-stipulations',id]},block)})};
      export const useSaveClosingStipulations=id=>write(id,'/closing-stipulations','PUT');export const useSeedClosingStipulations=id=>write(id,'/closing-stipulations/seed','POST');`,
    "@/lib/consoleAuth": `export const useConsoleAuth=()=>({isSignedIn:false,getToken:async()=>null});export const visualQaUser=()=>null;`,
    "@/store/role": `export const useActiveProfile=()=>({email:'qa@example.test'});`,
    "@/components/payments/FeeAllocationEditor": `export const FeeAllocationEditor=()=> <p>Made-up fee collection panel</p>;`,
  };
  await esbuild.build({ stdin: { resolveDir: root, loader: "tsx", contents: `
    import React,{useState}from'react';import{createRoot}from'react-dom/client';import{QueryClient,QueryClientProvider}from'@tanstack/react-query';
    import{UnderwritingFlow}from'@/components/file/UnderwritingFlow';import{DeskDecisionDrawer}from'@/components/communications/DeskDecisionDrawer';import'@/app/globals.css';import'@/app/app-extras.css';
    const flags=new URLSearchParams(location.search),PROFILE='file-a',TERMS={kind:'application_term_sheet',id:flags.has('prior-funded')?'terms-b':'terms-a',version:flags.has('prior-funded')?2:1};
    const BASIS={desk_approval:'the desk approved these terms itself and the client was not asked',client_outside_system:'the client gave this decision outside this system',relayed_by_partner:"a partner or representative relayed the client's decision",signed_paperwork:'signed paperwork for these terms is on file'};
    const item=(id,extra={})=>({id,item_key:TERMS.kind+':'+TERMS.id+':v'+TERMS.version,source_id:TERMS.id,source_version:TERMS.version,kind:'application_term_sheet',label:'Application financing terms v1',title:'Financing Terms',file_name:'financing-terms-v1.pdf',content_type:'application/pdf',size_bytes:48000,status:'pending',decision_status:'pending',...extra});
    const emailed={id:'emailed-a',subject:'Your financing terms',status:'sent',sent_at:'2026-11-30T15:00:00Z',expires_at:'2099-01-01T00:00:00Z',recipient_emails:['sample.client@example.test'],origin:'client_delivery',recorded_at:'2026-11-30T15:00:00Z',items:[item('emailed-item',{expires_at:'2099-01-01T00:00:00Z'})]};
    const state=window.desk={deliveries:flags.has('pending')?[emailed]:[],writes:[],byKey:{},fail:0,
      underwriting:{profile_id:PROFILE,accepted_amount:null,accepted_at:null,accepted_terms_ref:null,underwriting_status:'collecting_docs',forecast_fee_points:2,forecast_consulting_fee:1000,estimated_close_date:null,loan_id:null},
      closing:{profile_id:PROFILE,kind:TERMS.kind,term_sheet_id:TERMS.id,term_sheet_version:TERMS.version,status:'awaiting_decision',revision:1,closing_date:null,first_payment_date:null,contracted_first_payment_date:null,as_of:'2026-12-01',accepted_on:null,creditor_name:'Sample Capital Fund',loan_principal:'266250.00',servicing_loan_id:null,closed_at:null,blockers:[],funding_blockers:[],payoffs:[]}};
    if(flags.has('prior-funded'))state.underwriting={...state.underwriting,underwriting_status:'closed_won',accepted_amount:120000,accepted_at:'2026-11-01T12:00:00Z',accepted_terms_ref:{kind:'application_term_sheet',id:'terms-a',version:1,label:'Prior funded loan'}};
    const decisionOf=()=>state.deliveries.flatMap(d=>d.items).find(i=>['accepted','declined'].includes(i.decision_status));
    const stipulations=()=>{const accepted=state.underwriting.accepted_amount!=null;return{profile_id:PROFILE,accepted,accepted_amount:state.underwriting.accepted_amount,estimated_close_date:null,items:[],open_count:0,received_count:0,waived_count:0,terms_conditions:accepted?['Final verification of financial information']:[],ready_to_close:false}};
    window.fixtureApi=async(url,options={})=>{
      const body=options.body?JSON.parse(options.body):null;
      if(url.endsWith('/offer-deliveries'))return structuredClone({deliveries:state.deliveries});
      if(url.endsWith('/closing-stipulations'))return stipulations();
      if(url.includes('/coverage-closing')){const decided=decisionOf();return structuredClone({...state.closing,status:decided?decided.decision_status:'awaiting_decision',accepted_on:decided&&decided.decision_status==='accepted'?'2026-12-01':null})}
      if(url.endsWith('/offer-deliveries/desk-decision')){
        state.writes.push({url,method:options.method,body});
        if(state.fail>0){state.fail-=1;throw Error('The decision service is unavailable. Try again.')}
        if(state.byKey[body.idempotency_key])return structuredClone(state.byKey[body.idempotency_key]);
        if(body.item.term_sheet_id!==TERMS.id||body.item.expected_version!==TERMS.version)throw Error('The application terms changed. Reload before continuing.');
        if(decisionOf())throw Error('This version is already '+decisionOf().decision_status+'. Save a new terms version to record a new decision.');
        if(body.response==='declined'&&body.basis==='desk_approval')throw Error('A decline comes from the client or their representative.');
        const now='2026-12-01T18:30:00Z';
        // As the API does: a package the client was still weighing can no longer be answered.
        state.deliveries.forEach(d=>d.items.forEach(i=>{if(i.decision_status==='pending'){i.status=i.decision_status='superseded'}}));
        const decided=item('desk-item',{status:body.response,decision_status:body.response,responded_at:now,responded_name:'Sample Underwriter',response_channel:'desk',response_basis:body.basis,decision_contact_name:body.decision_contact_name??null,response_statement:'Recorded by Sample Underwriter: '+BASIS[body.basis]+'. Nothing was sent to the client with this decision.',response_reason:body.note,expires_at:null});
        const delivery={id:'desk-a',subject:'Application financing terms v1 · decided without sending',status:'completed',sent_at:null,expires_at:null,recipient_emails:[],origin:'desk_record',recorded_at:now,items:[decided]};
        state.deliveries=[delivery,...state.deliveries];
        if(body.response==='accepted')state.underwriting={...state.underwriting,accepted_amount:266250,accepted_at:now,accepted_terms_ref:{kind:'application_term_sheet',id:TERMS.id,version:1,label:'Application financing terms v1',amount:266250}};
        return structuredClone(state.byKey[body.idempotency_key]={delivery,item:decided});
      }
      throw Error('Unexpected call '+url);
    };
    const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
    const terms={...TERMS,status:'draft',label:'Financing terms v1',amount:266250,ratePct:22.31,termMonths:24,structureLabel:'Amortizing',interestOnlyMonths:0,paymentMonthly:13850,coverageAfter:1.31,recordedAt:'2026-11-30T15:00:00Z',sentToClient:false};
    function File(){const[underwriting,setUnderwriting]=useState(state.underwriting);const[version,setVersion]=useState(TERMS.version);window.reviseSavedTerms=()=>setVersion(value=>value+1);
      return <main style={{padding:16,maxWidth:1320,margin:'auto'}}><UnderwritingFlow profileId={PROFILE} terms={{...terms,version}} termsLoading={false} onEditTerms={()=>{}} financing={null} requestedAmount={266250}
        underwriting={underwriting} statusLabel='Collecting docs' saving={false} error={null} onStatusChange={()=>{}} onEditFees={()=>{}} onResponseRecorded={()=>setUnderwriting({...state.underwriting})}
        forecastEarnings={6325} feeInfo={{label:'Origination fee'}} marketplace={<p>Made-up marketplace controls</p>} publication={{published:false,label:'No marketplace offer'}}
        offer={{termsSelection:{key:'application_term_sheet:terms-a:1',ref:{kind:'application_term_sheet',term_sheet_id:'terms-a',expected_version:1},label:'Financing terms',description:'$266,250 at 22.31% APR for 24 months · version 1'},merchantSelection:null,merchantStatus:null,merchantStrip:<p>Made-up processing offer</p>,selectedKeys:['application_term_sheet:terms-a:1'],onSelectedKeys:()=>{},onCompose:()=>{window.composed=(window.composed||0)+1},receipt:null,contactSuppressed:flags.has('suppressed')}}
        loanId={null} onCreateFundingFile={()=>{}} canUnderwrite={!flags.has('readonly')}/></main>}
    function DrawerOnly(){return <DeskDecisionDrawer open onClose={()=>{}} profileId={PROFILE} terms={{...TERMS,label:'Financing terms',description:'$266,250 at 22.31% APR for 24 months · version 1'}} workingChanges/>}
    createRoot(document.getElementById('root')).render(<QueryClientProvider client={client}>{flags.has('drawer')?<DrawerOnly/>:<File/>}</QueryClientProvider>);
  ` }, outfile: path.join(directory, "app.js"), bundle: true, format: "iife", platform: "browser", jsx: "automatic", nodePaths: [path.join(root, "node_modules")], alias: { "@": path.join(root, "src") }, define: { "process.env": "{}", "process.env.NODE_ENV": '"development"', "process.env.NEXT_PUBLIC_API_URL": '"https://api.desk-decision.test"' }, loader: { ".module.css": "local-css" }, logLevel: "silent", plugins: [{ name: "stand-ins", setup(build: { onResolve: (filter: { filter: RegExp }, callback: (args: { path: string }) => unknown) => void; onLoad: (filter: { filter: RegExp; namespace: string }, callback: (args: { path: string }) => unknown) => void }) { build.onResolve({ filter: /.*/ }, args => args.path in mocks ? { path: args.path, namespace: "stand-in" } : undefined); build.onLoad({ filter: /.*/, namespace: "stand-in" }, args => ({ contents: mocks[args.path], loader: "tsx", resolveDir: root })); } }] });
  [script, css] = await Promise.all([readFile(path.join(directory, "app.js")), readFile(path.join(directory, "app.css"))]);
});

type Desk = { writes: Array<{ url: string; method: string; body: Record<string, unknown> }>; fail: number; deliveries: Array<{ id: string; items: Array<{ decision_status: string }> }> };
async function open(page: Page, query = "") {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route(`${ORIGIN}/**`, route => { const pathname = new URL(route.request().url()).pathname; return route.fulfill(pathname === "/app.js" ? { contentType: "text/javascript", body: script } : pathname === "/app.css" ? { contentType: "text/css", body: css } : { contentType: "text/html", body: '<!doctype html><html data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>' }); });
  await page.goto(`${ORIGIN}/${query}`);
  const desk = () => page.evaluate(() => structuredClone((window as unknown as { desk: Desk }).desk));
  // Read the error list only once the page has drawn what the last answer changed.
  const settled = async () => { await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => setTimeout(resolve, 50)))); return errors; };
  return { desk, settled };
}
const step = (page: Page, name: string) => page.getByRole("tab", { name: new RegExp(`^\\d?\\s*${name}`) });
async function picture(page: Page, name: string) {
  const directory = process.env.QC_SHOT_DIR;
  if (!directory) return;
  await mkdir(directory, { recursive: true });
  await page.screenshot({ path: path.join(directory, `${name}-${test.info().project.name}.png`), fullPage: true, animations: "disabled" });
}

const clientTerms = (page: Page) => page.getByRole("tabpanel", { name: /Client terms/ });
const clientButton = (page: Page, response: "accepted" | "declined") => response === "accepted" ? clientTerms(page).getByRole("button", { name:"Record client approval", exact:true }) : page.getByRole("menuitem", { name:"Record client denial", exact:true });
async function showHistory(page: Page) {
  await clientTerms(page).getByRole("button", { name:"Decision actions", exact:true }).click();
  await page.getByRole("menuitem", { name:"Delivery history", exact:true }).click();
}
async function showDelivery(page: Page) {
  await clientTerms(page).getByRole("button", { name:"Decision actions", exact:true }).click();
  await page.getByRole("menuitem", { name:"Prepare client delivery", exact:true }).click();
}
async function openClientDecision(page: Page, response: "accepted" | "declined", basis: string) {
  await step(page, "Client terms").click();
  if (response === "declined") await clientTerms(page).getByRole("button", { name:"Decision actions", exact:true }).click();
  await clientButton(page, response).click();
  const drawer = page.getByRole("dialog", { name: "Record client decision" });
  const source = drawer.getByLabel("On what basis", { exact: true });
  await expect(source).toHaveValue("");
  await expect(drawer.getByRole("button", { name: response === "accepted" ? "Record approval" : "Record denial", exact: true })).toBeDisabled();
  await expect(source.locator('option[value="desk_approval"]')).toHaveCount(0);
  await source.selectOption(basis);
  return drawer;
}

test("a desk-only approval stays attributable to staff and remains distinct from client authorization", async ({ page }) => {
  const f = await open(page);
  await expect(step(page, "Client terms")).toHaveAttribute("aria-selected", "true");
  await clientTerms(page).getByRole("button", { name:"Decision actions", exact:true }).click();
  await page.getByRole("menuitem", { name:"Internal desk approval", exact:true }).click();
  const drawer = page.getByRole("dialog", { name: "Decide without sending" });
  await expect(drawer).toContainText("$266,250 at 22.31% APR for 24 months");
  await drawer.getByLabel("Note (optional)", { exact: true }).fill("Approved at the weekly credit meeting");
  await drawer.getByRole("button", { name: "Approve these terms", exact: true }).click();
  await expect(drawer).toBeHidden();

  const desk = await f.desk();
  expect(desk.writes).toHaveLength(1);
  expect(desk.writes[0].body).toMatchObject({ item: { kind: "application_term_sheet", term_sheet_id: "terms-a", expected_version: 1 }, response: "accepted", basis: "desk_approval" });
  expect(String(desk.writes[0].body.idempotency_key)).toMatch(/^[0-9a-f-]{36}$/);
  await expect(clientTerms(page)).toContainText("Internal desk approval.");
  await showHistory(page);
  const record = clientTerms(page).locator(".offer-delivery-history-card");
  await expect(record).toContainText("the desk approved these terms itself and the client was not asked");
  await expect(record).toContainText("Approved at the weekly credit meeting");
  await showDelivery(page);
  await expect(clientTerms(page).getByLabel("Deliver terms to client")).toContainText("Not delivered");
  await expect(step(page, "Marketplace")).not.toHaveClass(/done/);
  expect(await f.settled()).toEqual([]);
});

test("a staff-recorded client denial keeps closing locked when direct contact is suppressed", async ({ page }) => {
  const f = await open(page, "?suppressed");
  await showDelivery(page);
  await expect(clientTerms(page).getByRole("button", { name: "Prepare client delivery", exact: true })).toBeDisabled();
  const drawer = await openClientDecision(page, "declined", "relayed_by_partner");
  await drawer.getByLabel("Client or representative name").fill("Fictional Representative");
  await drawer.getByLabel("Note (optional)", { exact: true }).fill("Client chose a different lender");
  await drawer.getByRole("button", { name: "Record denial", exact: true }).click();
  await expect(drawer).toBeHidden();
  const state = await f.desk();
  expect(state.writes).toHaveLength(1);
  expect(state.writes[0].body).toMatchObject({ item: { term_sheet_id: "terms-a", expected_version: 1 }, response: "declined", basis: "relayed_by_partner", decision_contact_name: "Fictional Representative", note: "Client chose a different lender" });
  await expect(clientTerms(page)).toContainText("The client declined these terms.");
  await showHistory(page);
  await expect(clientTerms(page).locator(".offer-delivery-history-card")).toContainText("a partner or representative relayed the client's decision");
  await step(page, "Closing").click();
  await expect(page.getByRole("button", { name: "Schedule closing", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Record funding and activate loan", exact: true })).toHaveCount(0);
  await expect(step(page, "Marketplace")).not.toHaveClass(/done/);
  expect(await f.settled()).toEqual([]);
});

test("client approval freezes the exact saved version and opens closing without listing the loan", async ({ page }) => {
  const f = await open(page);
  await expect(page.getByRole("tablist").getByRole("tab")).toHaveCount(3);
  await step(page, "Closing").click();
  await page.getByRole("button", { name: "Review client terms", exact: true }).click();
  await picture(page, "underwriting-client-terms");
  const drawer = await openClientDecision(page, "accepted", "client_outside_system");
  await drawer.getByLabel("Note (optional)", { exact: true }).fill("Client confirmed this version by phone");
  await page.evaluate(() => { (window as unknown as { desk: Desk }).desk.fail = 1; });
  const submit = drawer.getByRole("button", { name: "Record approval", exact: true });
  await submit.click();
  await expect(drawer.getByRole("alert")).toHaveText("The decision service is unavailable. Try again.");
  await expect(drawer.getByLabel("Note (optional)", { exact: true })).toHaveValue("Client confirmed this version by phone");
  await submit.click();
  await expect(drawer).toBeHidden();
  const state = await f.desk();
  expect(state.writes.map(write => write.url)).toEqual(Array(2).fill("/application-profiles/file-a/offer-deliveries/desk-decision"));
  expect(state.writes[0].body.idempotency_key).toBe(state.writes[1].body.idempotency_key);
  expect(state.writes[1].body).toMatchObject({ item: { kind: "application_term_sheet", term_sheet_id: "terms-a", expected_version: 1 }, response: "accepted", basis: "client_outside_system" });
  expect(state.deliveries).toHaveLength(1);
  await step(page, "Closing").click();
  await expect(page.getByLabel("Closing date", { exact: true })).toBeEnabled();
  await expect(step(page, "Marketplace")).not.toHaveClass(/done/);
  await picture(page, "client-approval-closing");
  expect(await f.settled()).toEqual([]);
});

test("a signed decision supersedes the pending copy and preserves the earlier delivery in history", async ({ page }) => {
  const f = await open(page, "?pending");
  await showHistory(page);
  await expect(clientTerms(page).getByRole("button", { name: /Record acceptance for/ })).toBeVisible();
  const drawer = await openClientDecision(page, "accepted", "signed_paperwork");
  await drawer.getByRole("button", { name: "Record approval", exact: true }).click();
  await expect(drawer).toBeHidden();
  await step(page, "Client terms").click();
  await showHistory(page);
  const cards = clientTerms(page).locator(".offer-delivery-history-card");
  await expect(cards).toHaveCount(2);
  await expect(cards.filter({ hasText: "Your financing terms" })).toContainText("superseded");
  await expect(cards.filter({ hasText: "Your financing terms" }).getByRole("button", { name: /Record acceptance|Record decline/ })).toHaveCount(0);
  await expect(cards.filter({ hasText: "decided without sending" })).toContainText("signed paperwork for these terms is on file");
  await showDelivery(page);
  await expect(clientTerms(page).getByLabel("Deliver terms to client")).toContainText("Available to client");
  expect((await f.desk()).writes).toHaveLength(1);
  expect(await f.settled()).toEqual([]);
});

test("read-only staff cannot decide terms and recording an older saved version requires confirmation", async ({ page }) => {
  const f = await open(page, "?readonly");
  await expect(clientButton(page, "accepted")).toHaveCount(0);
  await clientTerms(page).getByRole("button", { name:"Decision actions", exact:true }).click();
  await expect(clientButton(page, "declined")).toHaveCount(0);
  await page.keyboard.press("Escape");
  expect(await f.settled()).toEqual([]);

  const drawerOnly = await open(page, "?drawer");
  const drawer = page.getByRole("dialog", { name: "Decide without sending" });
  const approve = drawer.getByRole("button", { name: "Approve these terms", exact: true });
  await expect(approve).toBeDisabled();
  await drawer.getByLabel("Decide on saved version 1 as it stands", { exact: true }).check();
  await expect(approve).toBeEnabled();
  await picture(page, "decision-on-saved-version");
  expect(await drawerOnly.settled()).toEqual([]);
});

test("decision controls and the resulting audit detail stay within the viewport", async ({ page }) => {
  const f = await open(page);
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(await overflow()).toBeLessThanOrEqual(1);
  const drawer = await openClientDecision(page, "accepted", "signed_paperwork");
  const viewport = page.viewportSize()!;
  for (const control of [drawer.getByLabel("On what basis", { exact: true }), drawer.getByLabel("Note (optional)", { exact: true }), drawer.getByRole("button", { name: "Record approval", exact: true }), drawer.getByRole("button", { name: "Cancel", exact: true })]) {
    const box = (await control.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1);
  }
  await picture(page, "record-client-decision");
  await drawer.getByRole("button", { name: "Record approval", exact: true }).click();
  await expect(drawer).toBeHidden();
  await step(page, "Client terms").click();
  await showHistory(page);
  const note = clientTerms(page).locator(".offer-delivery-desk-note");
  await expect(note).toContainText("signed paperwork");
  expect(await note.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
  expect(await overflow()).toBeLessThanOrEqual(1);
  expect(await f.settled()).toEqual([]);
});

test("a revised version closes the pending decision without recording it against the new terms", async ({ page }) => {
  const f = await open(page);
  const drawer = await openClientDecision(page, "accepted", "client_outside_system");
  await drawer.getByLabel("Note (optional)", { exact: true }).fill("Decision for version one only");
  await page.evaluate(() => (window as unknown as { reviseSavedTerms: () => void }).reviseSavedTerms());
  await expect(drawer).toBeHidden();
  await expect(clientTerms(page)).toContainText("v2");
  expect((await f.desk()).writes).toEqual([]);
  expect(await f.settled()).toEqual([]);
});

test("a funded prior loan does not prevent a decision on distinct current terms", async ({ page }) => {
  const f = await open(page, "?prior-funded");
  await expect(clientButton(page, "accepted")).toBeEnabled();
  await expect(clientTerms(page)).toContainText("Saved v2");
  const drawer = await openClientDecision(page, "accepted", "signed_paperwork");
  await drawer.getByRole("button", { name: "Record approval", exact: true }).click();
  await expect(drawer).toBeHidden();
  const state = await f.desk();
  expect(state.writes).toHaveLength(1);
  expect(state.writes[0].body).toMatchObject({ item: { term_sheet_id: "terms-b", expected_version: 2 }, response: "accepted" });
  await step(page, "Closing").click();
  await expect(page.getByLabel("Closing date", { exact: true })).toBeEnabled();
  expect(await f.settled()).toEqual([]);
});
