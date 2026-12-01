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
    const flags=new URLSearchParams(location.search),PROFILE='file-a',TERMS={kind:'application_term_sheet',id:'terms-a',version:1};
    const BASIS={desk_approval:'the desk approved these terms itself and the client was not asked',client_outside_system:'the client gave this decision outside this system',relayed_by_partner:"a partner or representative relayed the client's decision",signed_paperwork:'signed paperwork for these terms is on file'};
    const item=(id,extra={})=>({id,item_key:'application_term_sheet:terms-a:v1',source_id:'terms-a',source_version:1,kind:'application_term_sheet',label:'Application financing terms v1',title:'Financing Terms',file_name:'financing-terms-v1.pdf',content_type:'application/pdf',size_bytes:48000,status:'pending',decision_status:'pending',...extra});
    const emailed={id:'emailed-a',subject:'Your financing terms',status:'sent',sent_at:'2026-11-30T15:00:00Z',expires_at:'2099-01-01T00:00:00Z',recipient_emails:['sample.client@example.test'],origin:'client_delivery',recorded_at:'2026-11-30T15:00:00Z',items:[item('emailed-item',{expires_at:'2099-01-01T00:00:00Z'})]};
    const state=window.desk={deliveries:flags.has('pending')?[emailed]:[],writes:[],byKey:{},fail:0,
      underwriting:{profile_id:PROFILE,accepted_amount:null,accepted_at:null,accepted_terms_ref:null,underwriting_status:'collecting_docs',forecast_fee_points:2,forecast_consulting_fee:1000,estimated_close_date:null,loan_id:null},
      closing:{profile_id:PROFILE,kind:TERMS.kind,term_sheet_id:TERMS.id,term_sheet_version:1,status:'awaiting_decision',revision:1,closing_date:null,first_payment_date:null,contracted_first_payment_date:null,as_of:'2026-12-01',accepted_on:null,creditor_name:'Sample Capital Fund',loan_principal:'266250.00',servicing_loan_id:null,closed_at:null,blockers:[],funding_blockers:[],payoffs:[]}};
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
        const decided=item('desk-item',{status:body.response,decision_status:body.response,responded_at:now,responded_name:'Sample Underwriter',response_channel:'desk',response_statement:'Recorded by Sample Underwriter: '+BASIS[body.basis]+'. Nothing was sent to the client with this decision.',response_reason:body.note,expires_at:null});
        const delivery={id:'desk-a',subject:'Application financing terms v1 · decided without sending',status:'completed',sent_at:null,expires_at:null,recipient_emails:[],origin:'desk_record',recorded_at:now,items:[decided]};
        state.deliveries=[delivery,...state.deliveries];
        if(body.response==='accepted')state.underwriting={...state.underwriting,accepted_amount:266250,accepted_at:now,accepted_terms_ref:{kind:'application_term_sheet',id:TERMS.id,version:1,label:'Application financing terms v1',amount:266250}};
        return structuredClone(state.byKey[body.idempotency_key]={delivery,item:decided});
      }
      throw Error('Unexpected call '+url);
    };
    const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
    const terms={...TERMS,status:'draft',label:'Financing terms v1',amount:266250,ratePct:22.31,termMonths:24,structureLabel:'Amortizing',interestOnlyMonths:0,paymentMonthly:13850,coverageAfter:1.31,recordedAt:'2026-11-30T15:00:00Z',sentToClient:false};
    function File(){const[underwriting,setUnderwriting]=useState(state.underwriting);
      return <main style={{padding:16,maxWidth:1320,margin:'auto'}}><UnderwritingFlow profileId={PROFILE} terms={terms} termsLoading={false} onEditTerms={()=>{}} financing={null} requestedAmount={266250}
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

test("the desk approves saved terms that were never sent, and closing opens from that decision", async ({ page }) => {
  const f = await open(page);
  await step(page, "Client response").click();
  const response = page.getByRole("tabpanel", { name: /Client response/ });
  await expect(step(page, "Client response")).toContainText("Not delivered");
  await expect(response.getByText("0 packages", { exact: true })).toBeVisible();
  await expect(response.getByText(/You do not have to send the terms to move on/)).toBeVisible();
  await picture(page, "1-before");

  await response.getByRole("button", { name: "Decide without sending", exact: true }).click();
  const drawer = page.getByRole("dialog", { name: "Decide without sending" });
  await expect(drawer.getByText("Nothing is sent to the client.", { exact: true })).toBeVisible();
  await expect(drawer.getByText("$266,250 at 22.31% APR for 24 months · version 1", { exact: true })).toBeVisible();
  await expect(drawer.getByLabel("Decision", { exact: true })).toHaveValue("accepted");
  await expect(drawer.getByLabel("On what basis", { exact: true })).toHaveValue("desk_approval");
  await picture(page, "2-drawer");
  await drawer.getByLabel("Note (optional)", { exact: true }).fill("Approved at the weekly credit meeting");
  await drawer.getByRole("button", { name: "Approve these terms", exact: true }).click();
  await expect(drawer).toBeHidden();

  // One request, for the exact saved version, and the page now reads accepted without claiming a delivery.
  const desk = await f.desk();
  expect(desk.writes).toHaveLength(1);
  expect(desk.writes[0].body).toMatchObject({ item: { kind: "application_term_sheet", term_sheet_id: "terms-a", expected_version: 1 }, response: "accepted", basis: "desk_approval", note: "Approved at the weekly credit meeting" });
  expect(String(desk.writes[0].body.idempotency_key)).toMatch(/^[0-9a-f-]{36}$/);
  await expect(step(page, "Client response")).toContainText("Accepted · desk decision");
  await expect(response.getByText("Accepted by desk decision.", { exact: true })).toBeVisible();
  await expect(response.getByLabel("Deliver terms to client").getByText("Not delivered", { exact: true })).toBeVisible();
  await expect(response.getByText("0 packages · 1 desk decision", { exact: true })).toBeVisible();
  const record = response.locator(".offer-delivery-history-card");
  await expect(record.getByText("Desk decision", { exact: true })).toBeVisible();
  await expect(record.getByText("Application financing terms v1 · decided without sending", { exact: true })).toBeVisible();
  await expect(record.getByText(/^Recorded .+ · nothing was sent to the client with it$/)).toBeVisible();
  await expect(record.getByText("Recorded by Sample Underwriter: the desk approved these terms itself and the client was not asked. Nothing was sent to the client with this decision. Note: Approved at the weekly credit meeting", { exact: true })).toBeVisible();
  await expect(record.getByRole("button", { name: /Record acceptance|Record decline/ })).toHaveCount(0);
  await expect(response.getByRole("button", { name: "Decide without sending", exact: true })).toHaveCount(0);
  await picture(page, "3-approved");

  await response.getByRole("button", { name: "Continue to closing", exact: true }).click();
  const closing = page.getByRole("tabpanel", { name: /Closing/ });
  await expect(closing.getByText(/Confirm acceptance of the current terms/)).toHaveCount(0);
  await expect(closing.getByText(/Stipulations open once the terms are accepted/)).toHaveCount(0);
  await expect(closing.getByRole("button", { name: /Add the 1 condition from the accepted terms/ })).toBeVisible();
  await expect(closing.getByRole("button", { name: "Create funding file", exact: true })).toBeEnabled();
  await picture(page, "4-closing");
  expect(await f.settled()).toEqual([]);
});

test("a file whose client may not be contacted can still be decided, and a decline never claims to be the desk's own", async ({ page }) => {
  const f = await open(page, "?suppressed");
  await step(page, "Client response").click();
  const response = page.getByRole("tabpanel", { name: /Client response/ });
  await expect(response.getByRole("button", { name: "Prepare client delivery", exact: true })).toBeDisabled();
  await expect(response.getByText(/Direct client contact is turned off on this file, so nothing can be sent from here\. You can still decide on the saved version yourself\./)).toBeVisible();
  await response.getByRole("button", { name: "Decide without sending", exact: true }).click();
  const drawer = page.getByRole("dialog", { name: "Decide without sending" });
  await drawer.getByLabel("Decision", { exact: true }).selectOption("declined");
  const basis = drawer.getByLabel("On what basis", { exact: true });
  await expect(basis).toHaveValue("client_outside_system");
  await expect(basis.locator("option")).toHaveText(["The client told us outside this system", "A partner or representative relayed it", "Signed paperwork is on file"]);
  await basis.selectOption("relayed_by_partner");
  await drawer.getByLabel("Note (optional)", { exact: true }).fill("Chose another lender");
  await drawer.getByRole("button", { name: "Record the decline", exact: true }).click();
  await expect(drawer).toBeHidden();
  expect((await f.desk()).writes[0].body).toMatchObject({ response: "declined", basis: "relayed_by_partner", note: "Chose another lender" });
  await expect(step(page, "Client response")).toContainText("Declined · desk decision");
  await expect(response.getByText("Declined, recorded by the desk.", { exact: true })).toBeVisible();
  await picture(page, "6-declined");
  await expect(response.getByText(/a partner or representative relayed the client's decision\. Nothing was sent to the client with this decision\./).first()).toBeVisible();
  await step(page, "Closing").click();
  await expect(page.getByRole("tabpanel", { name: /Closing/ }).getByText(/Confirm acceptance of the current terms/)).toBeVisible();
  expect(await f.settled()).toEqual([]);
});

test("a package the client was still weighing closes when the desk decides, and both stay in the history", async ({ page }) => {
  const f = await open(page, "?pending");
  await step(page, "Client response").click();
  const response = page.getByRole("tabpanel", { name: /Client response/ });
  await expect(step(page, "Client response")).toContainText("Awaiting client response");
  await expect(response.getByText("1 package", { exact: true })).toBeVisible();
  await expect(response.getByRole("button", { name: /Record acceptance for/ })).toBeVisible();
  await response.getByRole("button", { name: "Decide without sending", exact: true }).click();
  const drawer = page.getByRole("dialog", { name: "Decide without sending" });
  await drawer.getByLabel("On what basis", { exact: true }).selectOption("signed_paperwork");
  await drawer.getByRole("button", { name: "Approve these terms", exact: true }).click();
  await expect(drawer).toBeHidden();
  await expect(response.getByText("1 package · 1 desk decision", { exact: true })).toBeVisible();
  const cards = response.locator(".offer-delivery-history-card");
  await expect(cards).toHaveCount(2);
  await expect(cards.filter({ hasText: "Your financing terms" }).getByText("superseded", { exact: true }).first()).toBeVisible();
  await expect(cards.filter({ hasText: "Your financing terms" }).getByRole("button", { name: /Record acceptance|Record decline/ })).toHaveCount(0);
  await expect(cards.filter({ hasText: "decided without sending" }).getByText(/signed paperwork for these terms is on file/)).toBeVisible();
  // It did reach the client once, so the delivery line keeps saying so; the decision is the desk's.
  await expect(response.getByLabel("Deliver terms to client").getByText("Available to client", { exact: true })).toBeVisible();
  await expect(step(page, "Client response")).toContainText("Accepted · desk decision");
  await picture(page, "5-pending-then-decided");
  expect(await f.settled()).toEqual([]);
});

test("closing offers the same way forward, a failed attempt keeps the form, and a retry cannot decide twice", async ({ page }) => {
  const f = await open(page);
  await step(page, "Closing").click();
  const closing = page.getByRole("tabpanel", { name: /Closing/ });
  await expect(closing.getByText(/Stipulations open once the terms are accepted/)).toBeVisible();
  await expect(closing.getByText(/you can decide on the saved version yourself without sending it/)).toBeVisible();
  await page.evaluate(() => { (window as unknown as { desk: Desk }).desk.fail = 1; });
  await closing.getByRole("button", { name: "decide without sending", exact: true }).click();
  const drawer = page.getByRole("dialog", { name: "Decide without sending" });
  await drawer.getByLabel("Note (optional)", { exact: true }).fill("Keep this note");
  await drawer.getByRole("button", { name: "Approve these terms", exact: true }).click();
  await expect(drawer.getByRole("alert")).toHaveText("The decision service is unavailable. Try again.");
  await expect(drawer.getByLabel("Note (optional)", { exact: true })).toHaveValue("Keep this note");
  await drawer.getByRole("button", { name: "Approve these terms", exact: true }).click();
  await expect(drawer).toBeHidden();
  const desk = await f.desk();
  expect(desk.writes).toHaveLength(2);
  expect(desk.writes[1].body.idempotency_key).toBe(desk.writes[0].body.idempotency_key);
  expect(desk.deliveries).toHaveLength(1);
  await expect(closing.getByText(/Confirm acceptance of the current terms/)).toHaveCount(0);
  await expect(step(page, "Closing")).toContainText(/conditions open|Review closing conditions|Ready to close/);
  expect(await f.settled()).toEqual([]);
});

test("someone who cannot underwrite is offered no decision, and the form warns when the working loan has moved on", async ({ page }) => {
  const f = await open(page, "?readonly");
  await step(page, "Client response").click();
  await expect(page.getByRole("tabpanel", { name: /Client response/ }).getByRole("button", { name: "Decide without sending", exact: true })).toBeDisabled();
  await step(page, "Closing").click();
  await expect(page.getByRole("tabpanel", { name: /Closing/ }).getByRole("button", { name: "decide without sending", exact: true })).toHaveCount(0);
  expect(await f.settled()).toEqual([]);

  const drawerOnly = await open(page, "?drawer");
  const drawer = page.getByRole("dialog", { name: "Decide without sending" });
  await expect(drawer.getByText(/Your working loan has changes that are not in saved version 1\. This decision answers the saved version\./)).toBeVisible();
  // The saved version, not the working changes, is what gets decided: that has to be said before it counts.
  const approve = drawer.getByRole("button", { name: "Approve these terms", exact: true });
  await expect(approve).toBeDisabled();
  await drawer.getByLabel("Decide on saved version 1 as it stands", { exact: true }).check();
  await expect(approve).toBeEnabled();
  await picture(page, "7-working-changes");
  expect(await drawerOnly.settled()).toEqual([]);
});

test("the decision controls stay inside the page and the form at this width", async ({ page }) => {
  const f = await open(page);
  await step(page, "Client response").click();
  const response = page.getByRole("tabpanel", { name: /Client response/ });
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(await overflow()).toBeLessThanOrEqual(1);
  await response.getByRole("button", { name: "Decide without sending", exact: true }).click();
  const drawer = page.getByRole("dialog", { name: "Decide without sending" });
  const viewport = page.viewportSize()!;
  for (const control of [drawer.getByLabel("Decision", { exact: true }), drawer.getByLabel("On what basis", { exact: true }), drawer.getByLabel("Note (optional)", { exact: true }), drawer.getByRole("button", { name: "Approve these terms", exact: true }), drawer.getByRole("button", { name: "Cancel", exact: true })]) {
    const box = (await control.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1);
    expect(box.y + box.height).toBeLessThanOrEqual(viewport.height + 1);
  }
  await drawer.getByRole("button", { name: "Approve these terms", exact: true }).click();
  await expect(drawer).toBeHidden();
  expect(await overflow()).toBeLessThanOrEqual(1);
  // The statement is a sentence to read: it wraps inside its row instead of running off or being cut.
  const note = response.locator(".offer-delivery-desk-note");
  const row = (await response.locator(".offer-delivery-history-item").boundingBox())!, text = (await note.boundingBox())!;
  expect(text.x + text.width).toBeLessThanOrEqual(row.x + row.width + 1);
  expect(await note.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
  expect(await f.settled()).toEqual([]);
});
