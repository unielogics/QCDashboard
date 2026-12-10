import { expect, test, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

// Real underwriting workspace, delivery history and response form. Services and
// unrelated closing/billing panels use fictional, in-memory records only.
let script: Buffer, css: Buffer;
test.beforeAll(async () => {
  const root = process.cwd(), require = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(require.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const directory = await mkdtemp(path.join(os.tmpdir(), "qc-underwriting-workspace-"));
  const mocks: Record<string, string> = {
    "@/hooks/useApi": `const call=(...args)=>window.fixtureApi(...args);export const useCurrentUser=()=>({authScope:'session:qa',data:{id:'qa',role:location.search.includes('readonly')?'client':'loan_exec'}});export const useAuthedApi=()=>call;export const useClosingStipulations=()=>({data:{open_count:0,ready_to_close:true}});`,
    "@/lib/consoleAuth": `export const useConsoleAuth=()=>({isSignedIn:false,getToken:async()=>null});export const visualQaUser=()=>null;`,
    "@/store/role": `export const useActiveProfile=()=>({email:'qa@example.test'});`,
    "@/components/file/ClosingStipulationsPanel": `import{useState}from'react';export function ClosingStipulationsPanel(){const[text,setText]=useState('');return <label>Closing note<input aria-label='Closing note' value={text} onChange={e=>setText(e.target.value)}/></label>}`,
    "@/components/payments/FeeAllocationEditor": `export const FeeAllocationEditor=()=> <p>Fictional fee collection panel</p>;`,
  };
  await esbuild.build({ stdin: { resolveDir: root, loader: "tsx", contents: `
    import React,{useState}from'react';import{createRoot}from'react-dom/client';import{QueryClient,QueryClientProvider}from'@tanstack/react-query';import{UnderwritingFlow}from'@/components/file/UnderwritingFlow';import'@/app/globals.css';import'@/app/app-extras.css';
    import{ClientOfferInbox}from'@/components/client/ClientOfferInbox';
    const sent={id:'sent-a',subject:'Synthetic client offer',status:'sent',sent_at:'2026-11-09T15:00:00Z',expires_at:'2026-12-09T15:00:00Z',recipient_emails:['client@example.test'],items:[{id:'item-a',item_key:'application_term_sheet:terms-a:v2',source_id:'terms-a',source_version:2,kind:'application_term_sheet',label:'Financing terms',title:'Synthetic financing terms v2',file_name:'financing-terms-v2.pdf',content_type:'application/pdf',status:'pending',decision_status:'pending',expires_at:'2026-12-09T15:00:00Z'}]};
    if (location.search.includes('borrower')) {
      sent.expires_at = sent.items[0].expires_at = new Date(Date.now() + 86400000).toISOString();
      sent.items[0].coverage_payoffs = [{lender:'Sample Bank',balance:'3620.80'}];
    }
    let deliveries=[sent],saved={profile_id:'synthetic-a',accepted_amount:null,accepted_terms_ref:null,underwriting_status:'collecting_docs',forecast_fee_points:2,forecast_consulting_fee:1000,estimated_close_date:null};window.writes=[];window.editCount=0;
    window.fixtureApi=async(url,options)=>{if(url.endsWith('/offer-deliveries'))return structuredClone({deliveries});if(url.endsWith('/manual-response')){const body=JSON.parse(options.body);window.writes.push({url,body});if(window.failResponse)throw Error('Synthetic response failure');sent.items[0]={...sent.items[0],status:body.response,decision_status:body.response,responded_name:body.responder_name,responded_at:body.received_at};sent.status='completed';if(body.response==='accepted')saved={...saved,accepted_amount:200000,accepted_at:body.received_at,accepted_terms_ref:{kind:'application_term_sheet',id:'terms-a',version:2,amount:200000,rate_pct:15,term_months:24,label:'Synthetic terms'}};return structuredClone({delivery:sent,item:sent.items[0]})}throw Error('Unexpected synthetic request '+url)};
    const deliveryApi = window.fixtureApi;
    let closing = { profile_id:'synthetic-a', kind:'application_term_sheet', term_sheet_id:'terms-a', term_sheet_version:2,
      status:'awaiting_decision', revision:1, closing_date:null, first_payment_date:null, as_of:'2025-06-30', accepted_on:'2025-06-24',
      creditor_name:'Fixture Funding', loan_principal:'200000.00', servicing_loan_id:null, blockers:[], funding_blockers:[], payoffs:[{debt_id:'debt-1',lender:'Sample Bank',amount:'3620.80',balance:'4701.00'}] };
    window.fixtureApi = async (url, options = {}) => {
      if (!url.includes('/coverage-closing')) return deliveryApi(url,options);
      if (!options.method) {
        window.closingReads=(window.closingReads || 0)+1;
        const version = window.currentTermsVersion;
        if (version !== 2) return {...closing,term_sheet_version:version,status:'awaiting_decision',blockers:['This terms version needs its own decision.']};
        return {...closing,funding_blockers:window.blockFunding ? ['Resolve the open closing stipulation.'] : [],status:['scheduled','closed'].includes(closing.status) ? closing.status : sent.items[0].status === 'pending' ? 'awaiting_decision' : sent.items[0].status};
      }
      const body=JSON.parse(options.body);
      window.writes.push({url,method:options.method,body});
      if (window.failClosing) throw Error('Review settlement evidence and retry.');
      if (sent.items[0].status !== 'accepted' || body.expected_revision !== closing.revision || body.term_sheet_id !== 'terms-a') throw Error('Closing record changed.');
      if (url.endsWith('/schedule')) closing = {...closing,status:'scheduled',revision:2,closing_date:body.closing_date,first_payment_date:body.first_payment_date};
      else if (url.endsWith('/close') && closing.status === 'scheduled' && !window.blockFunding) closing = {...closing,status:'closed',revision:3,servicing_loan_id:'serviced-1'};
      else throw Error('Unexpected closing write.');
      return structuredClone(closing);
    };
    const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
    function App(){const embedded=location.search.includes('financials');const[requestedStep,setRequestedStep]=useState('terms'),[stepRequest,setStepRequest]=useState(0);const focusStep=step=>{setRequestedStep(step);setStepRequest(value=>value+1)};const[version,setVersion]=useState(2),[published,setPublished]=useState(false),[underwriting,setUnderwriting]=useState(saved),[draft,setDraft]=useState({accepted_amount:'',estimated_close_date:''}),[opened,setOpened]=useState(false);const terms={kind:'application_term_sheet',id:'terms-a',version,status:'draft',label:'Synthetic terms',amount:200000,ratePct:15,termMonths:24,structureLabel:'Amortizing',interestOnlyMonths:0,paymentMonthly:9697,coverageAfter:1.3,recordedAt:'2026-11-09T15:00:00Z',sentToClient:version===2};window.currentTermsVersion=version;return <QueryClientProvider client={client}><main style={{padding:16,maxWidth:1300,margin:'auto'}}><h2>Synthetic underwriting review</h2><nav style={{display:'flex',gap:12,marginBottom:16}}><button onClick={()=>setVersion(3)}>New terms version</button><button onClick={()=>setPublished(true)}>Publish fixture offer</button>{embedded?<><button onClick={()=>focusStep('terms')}>Focus client decision</button><button onClick={()=>focusStep('close')}>Focus closing</button></>:null}</nav><UnderwritingFlow embeddedInFinancials={embedded} initialStep={requestedStep} stepRequest={stepRequest} programSelection={embedded?<p>Duplicate program selector</p>:null} termsActions={embedded?<button type='button'>Saved dealer PDF preview</button>:null} profileId='synthetic-a' terms={terms} termsLoading={false} onEditTerms={()=>{window.editCount++;setOpened(true)}} financing={null} requestedAmount={200000} underwriting={underwriting} statusLabel='Collecting docs' draft={draft} onDraftChange={patch=>setDraft(value=>({...value,...patch}))} saving={false} error={null} onRecordAcceptance={patch=>{window.writes.push({patch});setUnderwriting(value=>({...value,...patch}))}} onStatusChange={status=>window.writes.push({status})} onEditFees={()=>{}} onResponseRecorded={()=>{setUnderwriting({...saved});setDraft(value=>({...value,accepted_amount:saved.accepted_amount==null?'':String(saved.accepted_amount)}))}} forecastEarnings={5000} feeInfo={{label:'Origination fee'}} marketplace={<p>Synthetic marketplace offer controls</p>} publication={{published,label:published?'Offer published':'Offer draft · not published'}} offer={{termsSelection:{key:'terms-a-v'+version,ref:{kind:'application_term_sheet',term_sheet_id:'terms-a',expected_version:version},label:'Financing terms',description:'Synthetic terms v'+version},merchantSelection:null,merchantStatus:null,merchantStrip:null,selectedKeys:['terms-a-v'+version],onSelectedKeys:()=>{},onCompose:()=>{window.composeCount=(window.composeCount||0)+1},receipt:{id:'merchant-only',status:'sent',sent_at:'2026-11-09T15:00:00Z',expires_at:'2026-12-09T15:00:00Z'},contactSuppressed:false}} loanId={null} onCreateFundingFile={()=>{window.writes.push({funding:true})}} canUnderwrite/>{opened?<p data-testid='terms-opened'>Shared full terms requested</p>:null}</main></QueryClientProvider>};createRoot(document.getElementById('root')).render(location.search.includes('borrower') ? <ClientOfferInbox mode='account' defaultResponderName='Sample Client'/> : <App/>);
  ` }, outfile: path.join(directory, "app.js"), bundle: true, format: "iife", platform: "browser", jsx: "automatic", nodePaths: [path.join(root, "node_modules")], alias: { "@": path.join(root, "src") }, define: { "process.env": "{}", "process.env.NODE_ENV": '"development"' }, loader: { ".module.css": "local-css" }, plugins: [{ name: "synthetic-services", setup(build: { onResolve: (filter: { filter: RegExp }, callback: (args: { path: string }) => unknown) => void; onLoad: (filter: { filter: RegExp; namespace: string }, callback: (args: { path: string }) => unknown) => void }) { build.onResolve({ filter: /.*/ }, args => args.path in mocks ? { path: args.path, namespace: "fixture" } : undefined); build.onLoad({ filter: /.*/, namespace: "fixture" }, args => ({ contents: mocks[args.path], loader: "tsx", resolveDir: root })); } }] });
  [script, css] = await Promise.all([readFile(path.join(directory, "app.js")), readFile(path.join(directory, "app.css"))]);
});
test.beforeEach(async ({ page }) => {
  await page.route("http://underwriting.test/**", route => { const pathname = new URL(route.request().url()).pathname; return route.fulfill(pathname === "/app.js" ? { contentType: "text/javascript", body: script } : pathname === "/app.css" ? { contentType: "text/css", body: css } : { contentType: "text/html", body: '<html><head><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>' }); });
  await page.goto("http://underwriting.test/");
});

async function openDeliveryHistory(page: Page) {
  await page.getByRole("tab", { name: /^Client (terms|decision)/ }).click();
  await page.getByRole("button", { name:"Decision actions", exact:true }).click();
  await page.getByRole("menuitem", { name:"Delivery history", exact:true }).click();
}
async function openClientDelivery(page: Page) {
  await page.getByRole("tab", { name: /^Client (terms|decision)/ }).click();
  await page.getByRole("button", { name:"Decision actions", exact:true }).click();
  await page.getByRole("menuitem", { name:"Prepare client delivery", exact:true }).click();
}

test("shows one focused step, shares the full editor entry point and retains hidden closing edits", async ({ page }, info) => {
  const errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
  await expect(page.getByRole("tabpanel")).toHaveCount(1);
  await page.getByRole("button", { name: "Open full terms", exact: true }).click();
  await expect(page.getByTestId("terms-opened")).toHaveText("Shared full terms requested");
  expect(await page.evaluate(() => (window as unknown as { editCount: number }).editCount)).toBe(1);
  await page.screenshot({ path: info.outputPath("underwriting-terms.png"), fullPage: true });
  await page.getByRole("tab", { name: /^Closing/ }).click();
  await page.getByLabel("Closing note").fill("Keep this draft while reviewing the offer");
  await page.getByRole("tab", { name: /^Client (terms|decision)/ }).click();
  await page.getByRole("tab", { name: /^Closing/ }).click();
  await expect(page.getByLabel("Closing note")).toHaveValue("Keep this draft while reviewing the offer");
  await page.getByRole("tab", { name: /^Closing/ }).press("Home");
  await expect(page.getByRole("tab", { name: /^Client (terms|decision)/ })).toBeFocused();
  await page.getByRole("tab", { name: /^Client (terms|decision)/ }).press("ArrowRight");
  await expect(page.getByRole("tab", { name: /^Closing/ })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("tab", { name: /^Closing/ }).press("ArrowRight");
  await expect(page.getByRole("tab", { name: /^Marketplace/ })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tablist", { name: "Underwriting steps" }).getByRole("tab")).toHaveCount(3);
  expect(errors).toEqual([]);
});

test("client delivery does not mark the marketplace offer published", async ({ page }) => {
  const publication = page.getByRole("tab", { name: /^Marketplace/ });
  await expect(publication).not.toHaveClass(/done/);
  await openClientDelivery(page);
  await expect(page.getByRole("tabpanel")).toContainText("Available to client");
  await page.getByRole("button", { name: "Publish fixture offer" }).click();
  await expect(publication).toHaveClass(/done/);
  await publication.click();
  await expect(page.getByRole("tabpanel")).toContainText("Synthetic marketplace offer controls");
});

test("an old loan delivery or merchant receipt does not mark new client terms delivered", async ({ page }) => {
  await page.getByRole("button", { name: "New terms version" }).click();
  await openClientDelivery(page);
  await expect(page.getByRole("tabpanel")).toContainText("Not delivered");
  await expect(page.getByRole("tabpanel")).not.toContainText("Available to client");
  await expect(page.getByRole("button", { name: "Prepare client delivery", exact: true })).toBeEnabled();
});

for (const response of ["accepted", "declined"] as const) test(`records a ${response} client response against its exact sent version`, async ({ page }, info) => {
  await openDeliveryHistory(page);
  await page.getByRole("button", { name: response === "accepted" ? "Record acceptance for Financing terms" : "Record decline for Financing terms", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Record client response", exact: true });
  await expect(dialog.getByLabel("Response", { exact: true })).toHaveValue(response);
  await dialog.getByLabel("Responder", { exact: true }).fill("Synthetic Client");
  await dialog.getByText("I attest that this accurately records", { exact: false }).click();
  await dialog.getByRole("button", { name: "Record response", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const writes = await page.evaluate(() => (window as unknown as { writes: { url?: string; body?: { response: string }; status?: string }[] }).writes);
  expect(writes).toHaveLength(1);
  expect(writes[0].url).toContain("/offer-deliveries/sent-a/items/item-a/manual-response");
  expect(writes[0].body?.response).toBe(response);
  expect(writes[0].status).toBeUndefined();
  await expect(page.getByRole("tabpanel")).toContainText(response === "accepted" ? "Client accepted." : "The client declined these terms.");
  await page.screenshot({ path: info.outputPath(`client-${response}.png`), fullPage: true });
  await page.getByRole("tab", { name: /^Closing/ }).click();
  if (response === "accepted") await expect(page.getByLabel("Closing date", { exact: true })).toBeEnabled();
  else await expect(page.getByRole("tabpanel")).toContainText("Confirm acceptance of the current terms");
  if (response === "accepted") {
    await page.getByRole("button", { name: "New terms version" }).click();
    await page.getByRole("tab", { name:/^Client (terms|decision)/ }).click();
    await expect(page.getByRole("tabpanel")).toContainText("recorded acceptance answers Synthetic terms v2");
    await page.getByRole("tab", { name: /^Closing/ }).click();
    await expect(page.getByRole("region", { name: "Coverage plan and closing" })).toContainText("This terms version needs its own decision.");
    await expect(page.getByRole("button", { name: "Record funding and activate loan" })).toHaveCount(0);
  }
});

test("failed response keeps the entered response available for retry", async ({ page }) => {
  await page.evaluate(() => { (window as unknown as { failResponse: boolean }).failResponse = true; });
  await openDeliveryHistory(page);
  await page.getByRole("button", { name: "Record decline for Financing terms", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Record client response", exact: true });
  await dialog.getByLabel("Responder", { exact: true }).fill("Synthetic Client");
  await dialog.getByText("I attest that this accurately records", { exact: false }).click();
  await dialog.getByRole("button", { name: "Record response", exact: true }).click();
  await expect(dialog).toContainText("Synthetic response failure");
  await expect(dialog.getByLabel("Responder", { exact: true })).toHaveValue("Synthetic Client");
  await expect(dialog.getByLabel("Response", { exact: true })).toHaveValue("declined");
  await expect(dialog.getByRole("button", { name: "Record response", exact: true })).toBeEnabled();
});

test("schedules accepted terms, confirms posted payoffs and opens the new servicing loan", async ({ page }) => {
  await openDeliveryHistory(page);
  await page.getByRole("button", { name: "Record acceptance for Financing terms" }).click();
  const dialog = page.getByRole("dialog", { name: "Record client response" });
  await dialog.getByLabel("Responder", { exact: true }).fill("Sample Client");
  await dialog.getByText("I attest that this accurately records").click();
  await dialog.getByRole("button", { name: "Record response", exact: true }).click();
  await page.getByRole("button", { name: "Continue to closing" }).click();
  const panel = page.getByRole("region", { name: "Coverage plan and closing" });
  await expect(panel).toContainText("$200,000.00");
  await expect(panel).toContainText("Sample Bank");
  await expect(panel).toContainText("$3,620.80");
  await panel.getByLabel("Closing date", { exact: true }).fill("2025-06-30");
  await panel.getByLabel("First payment due", { exact: true }).fill("2025-06-30");
  await expect(panel.getByRole("button", { name: "Schedule closing", exact: true })).toBeDisabled();
  await panel.getByLabel("First payment due", { exact: true }).fill("2025-07-31");
  await panel.getByRole("button", { name: "Schedule closing", exact: true }).click();
  await expect(panel).toContainText("Closing scheduled");
  const activate = panel.getByRole("button", { name: "Record funding and activate loan" });
  await expect(activate).toBeDisabled();
  await panel.getByLabel("Funding or settlement reference", { exact: true }).fill("Settlement 100");
  await expect(activate).toBeDisabled();
  await panel.getByRole("checkbox").check();
  await page.evaluate(() => { (window as unknown as { blockFunding: boolean }).blockFunding = true; });
  await panel.getByRole("button", { name:"Closing record actions", exact:true }).click();
  await page.getByRole("menuitem", { name:"Refresh closing status", exact:true }).click();
  await expect(panel).toContainText("Resolve the open closing stipulation.");
  await expect(activate).toBeDisabled();
  await page.evaluate(() => { (window as unknown as { blockFunding: boolean }).blockFunding = false; });
  await panel.getByRole("button", { name:"Closing record actions", exact:true }).click();
  await page.getByRole("menuitem", { name:"Refresh closing status", exact:true }).click();
  await expect(activate).toBeEnabled();
  await page.evaluate(() => { (window as unknown as { failClosing: boolean }).failClosing = true; });
  await activate.click();
  await expect(panel.getByRole("alert")).toContainText("Review settlement evidence");
  await expect(panel.getByRole("link", { name: "Open active loan" })).toHaveCount(0);
  await page.evaluate(() => { (window as unknown as { failClosing: boolean }).failClosing = false; });
  await activate.click();
  await expect(panel).toContainText("Debts paid at closing");
  await expect(panel.getByRole("link", { name: "Open active loan" })).toHaveAttribute("href", "/loans/servicing/serviced-1");
  const writes = await page.evaluate(() => (window as unknown as { writes: {url:string;method:string;body:unknown}[] }).writes);
  expect(writes[1]).toEqual({url:"/application-profiles/synthetic-a/coverage-closing/schedule",method:"PUT",body:{kind:"application_term_sheet",term_sheet_id:"terms-a",expected_revision:1,closing_date:"2025-06-30",first_payment_date:"2025-07-31"}});
  expect(writes[3]).toEqual({url:"/application-profiles/synthetic-a/coverage-closing/close",method:"POST",body:{kind:"application_term_sheet",term_sheet_id:"terms-a",expected_revision:2,creditor_name:"Fixture Funding",confirm_funding:true,reference:"Settlement 100"}});
});


test("the borrower reviews the delivered payoff selection before responding", async ({ page }) => {
  await page.goto("http://underwriting.test/?borrower");
  await page.getByText("View payoff selection").click();
  await expect(page.getByRole("region", {name:"Offers and documents"})).toContainText("Sample Bank");
  const accept = page.getByRole("button", { name: "Accept terms & proceed" });
  await accept.click();
  const response = page.getByRole("dialog");
  await expect(response).toBeFocused();
  await expect(response).toContainText("Sample Bank");
  await expect(response).toContainText("$3,620.80");
  const confirm = response.getByRole("button", { name: "Confirm response" });
  await expect(confirm).toBeDisabled();
  await response.getByRole("checkbox").check();
  await expect(confirm).toBeEnabled();
  await confirm.focus();
  await page.keyboard.press("Tab");
  await expect(response.getByRole("button", {name:"Close response"})).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(confirm).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(accept).toBeFocused();
  await page.getByRole("button", { name: "Decline", exact:true }).click();
  await expect(page.getByRole("dialog")).toContainText("$3,620.80");
  expect(await page.evaluate(() => (window as unknown as {writes:unknown[]}).writes)).toEqual([]);
});

test("a non-underwriting role cannot read the staff closing panel", async ({ page }) => {
  await page.goto("http://underwriting.test/?readonly");
  await page.getByRole("tab", { name: /^Closing/ }).click();
  await expect(page.getByLabel("Closing note")).toBeVisible();
  await expect(page.getByRole("region", { name: "Coverage plan and closing" })).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as {closingReads?:number}).closingReads || 0)).toBe(0);
});


test("Financials reuses the shared terms editor and keeps decisions and delivery without a second loan preview", async ({ page }, info) => {
  await page.goto("http://underwriting.test/?financials");
  await expect(page.getByRole("tab", { name: /^Client decision/ })).toBeVisible();
  await expect(page.locator(".uw-terms-layout, .uw-terms-preview")).toHaveCount(0);
  await expect(page.getByText("Duplicate program selector", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("heading", { name:"Decision & closing", exact:true })).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Record client approval", exact: true })).toBeEnabled();
  await page.screenshot({ path: info.outputPath("financials-decision-overview.png"), fullPage: true });
  await page.getByRole("button", { name:"Decision actions", exact:true }).click();
  await expect(page.getByRole("group", { name:"Saved terms", exact:true })).toBeVisible();
  await expect(page.getByRole("menuitem", { name:"Record client denial", exact:true })).toBeEnabled();
  await expect(page.getByRole("menuitem", { name:"Internal desk approval", exact:true })).toBeEnabled();
  await page.screenshot({ path: info.outputPath("financials-decision-actions.png"), fullPage: true });
  await page.getByRole("menuitem", { name:"Review saved terms", exact:true }).click();
  await expect(page.getByTestId("terms-opened")).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { editCount: number }).editCount)).toBe(1);
  await openClientDelivery(page);
  await expect(page.getByRole("button", { name: "Saved dealer PDF preview", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Review client delivery", exact: true })).toBeEnabled();
  await openDeliveryHistory(page);
  await expect(page.locator(".offer-delivery-history")).toBeVisible();
  const deliveryItem = page.locator(".offer-delivery-history-item").first();
  const itemLabel = deliveryItem.locator(":scope > span:nth-child(2)");
  await expect(itemLabel).toContainText("Financing terms");
  expect((await itemLabel.boundingBox())!.width).toBeGreaterThan(150);
  const rowBox = (await deliveryItem.boundingBox())!;
  for (const button of await deliveryItem.getByRole("button").all()) {
    const box = (await button.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(rowBox.x);
    expect(box.x + box.width).toBeLessThanOrEqual(rowBox.x + rowBox.width + 1);
  }
  expect(await page.evaluate(() => (window as unknown as { writes: unknown[] }).writes)).toEqual([]);
  await page.screenshot({ path: info.outputPath("financials-client-decision.png"), fullPage: true });
});

test("Financials repeated handoffs focus the requested step and retain closing drafts", async ({ page }) => {
  await page.goto("http://underwriting.test/?financials");
  await page.getByRole("button", { name: "Focus closing", exact: true }).click();
  await expect(page.locator("#uw-close")).toBeVisible();
  await page.getByLabel("Closing note").fill("Keep the synthetic closing draft");
  await page.getByRole("tab", { name: /^Client decision/ }).click();
  // The same requested step must be honored again after a local tab change.
  await page.getByRole("button", { name: "Focus closing", exact: true }).click();
  await expect(page.getByLabel("Closing note")).toHaveValue("Keep the synthetic closing draft");
  await page.getByRole("button", { name: "Focus client decision", exact: true }).click();
  await expect(page.locator("#uw-terms")).toBeVisible();
  await page.getByRole("tab", { name: /^Marketplace/ }).click();
  await expect(page.getByRole("tabpanel")).toContainText("Synthetic marketplace offer controls");
  expect(await page.evaluate(() => (window as unknown as { writes: unknown[] }).writes)).toEqual([]);
});
