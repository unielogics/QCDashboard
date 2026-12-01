import { expect, test, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import path from "node:path";

const origin = "https://servicing.test";
const loan = {
  id:"facility-1", profile_id:"company-1", term_sheet_id:"term-1", borrower_name:"Avery Carter", business_name:"Pilot Hotel",
  status:"overdue", closed_on:"2026-10-01", maturity_date:"2027-10-01", rate_pct:8.25,
  original_principal_cents:1200000, outstanding_principal_cents:1200000, next_due_on:"2026-11-01", next_due_cents:110000,
  past_due_cents:110000, days_past_due:30, contact:{name:"Avery Carter", email:"avery@example.test", href:"/clients/1"},
  file:{id:"company-1", href:"/files/1"}, bucket:{id:"bucket-1", name:"Hotel closing documents", href:"/admin/buckets?bucket=bucket-1"},
  listings:[{id:"1", name:"Hotel participation", ref:"HTL-12", href:"/admin/marketplace/1"}],
  executed_contracts:[{id:"doc-1", title:"Servicing agreement", scope:"loan", signed_at:"2026-10-01", download_path:"/contracts/1", download_kind:"signed_url"}],
  term_sheet:{id:"term-1", version:2, download_path:"/offers/1/document"},
  paid_off_debts:[{label:"Prior lender",amount_cents:200000}],
  refinance:{days_to_maturity:304, notes:[], coverage_plan_href:"/files/1/workspace?tool=coverage", debt_schedule_href:"/files/1/workspace?tool=forms&kind=debt_schedule&view=worksheet&debtId=debt-1"},
};
const installment = {id:"i-1",sequence:1,due_date:"2026-11-01",amount_cents:110000,remaining_cents:110000,paid_cents:0,status:"overdue",days_past_due:30,can_record_manual:true};
const today = "2026-12-01";
let bundle: string, css: string;
test.beforeAll(async () => {
  const root = process.cwd();
  const resolve = createRequire(path.join(root,"package.json"));
  const esbuild = createRequire(createRequire(resolve.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const result = await esbuild.build({stdin:{resolveDir:root,loader:"tsx",contents:[
    "import React from 'react'; import {createRoot} from 'react-dom/client'; import {QueryClient,QueryClientProvider} from '@tanstack/react-query';",
    "import Portfolio from '@/app/loans/page'; import Detail from '@/app/loans/servicing/[id]/page'; import '@/app/globals.css'; import '@/app/app-extras.css';",
    "const qc=new QueryClient({defaultOptions:{queries:{retry:false}}}); createRoot(document.getElementById('app')).render(<QueryClientProvider client={qc}>{location.pathname==='/loans'?<Portfolio/>:<Detail params={{id:'facility-1'}}/>}</QueryClientProvider>);",
  ].join("\n")},write:false,outdir:"bundle",bundle:true,format:"iife",platform:"browser",jsx:"automatic",
    alias:{"@":path.join(root,"src")},external:["/images/*","/fonts/*","/icons/*"],define:{"process.env.NODE_ENV":'"production"', "process.env.NEXT_PUBLIC_API_URL":JSON.stringify(origin)},
    plugins:[{name:"signed-test-session",setup(build: {onResolve:Function; onLoad:Function}) {
      build.onResolve({filter:/^next\/navigation$/},()=>({path:"navigation",namespace:"qa-router"}));
      build.onLoad({filter:/.*/,namespace:"qa-router"},()=>({contents:"export const useRouter=()=>({push:path=>history.pushState(null,'',path)});"}));
      build.onResolve({filter:/^(@\/hooks\/useApi|next\/link)$/},(a:{path:string})=>({path:a.path,namespace:"session"}));
      build.onLoad({filter:/.*/,namespace:"session"},(a:{path:string})=>({resolveDir:root,loader:"tsx",contents:a.path==="next/link"
        ? "export default function Link({href,children,...props}){return <a href={href} {...props}>{children}</a>}"
        : "import {api} from '@/lib/api';export const useAuthedApi=()=>((p,o)=>api(p,{...o,retryDelaysMs:[],authToken:'fixture'})); export const useCurrentUser=()=>({data:{id:'staff-1',role:location.search.includes('partner')?'dealer_partner':'loan_exec',name:'Desk Staff',email:'staff@example.test'}});"}));
    }}],
  });
  bundle = result.outputFiles.find((f:{path:string})=>f.path.endsWith(".js")).text;
  css = result.outputFiles.find((f:{path:string})=>f.path.endsWith(".css")).text;
});

async function setup(page:Page, scenario: "normal" | "newer-term" | "client-terms" | "file-bucket" | "dealer-agreement" | "manual-only" = "normal") {
  const calls: string[] = [];
  const posts: Record<string,unknown>[] = [];
  const receipt = {id:"receipt-1",installment_id:"i-1",method:"manual",amount_cents:10000,status:"posted",date:today,reference:"CK-194",proof_path:"/proof/receipt-1"};
  const agreementId = scenario === "client-terms" ? "agreement-on-file" : loan.term_sheet_id;
  const needsAgreement = scenario === "dealer-agreement" || scenario === "manual-only";
  let linked = scenario !== "client-terms" && !needsAgreement;
  let plan: Record<string, unknown> | null = null;
  const filed = [...loan.executed_contracts];
  let credited = false;
  let uploads = 0;
  await page.route("**/*", async route => {
    const url = new URL(route.request().url()), address = url.pathname;
    if (url.origin !== origin) return route.abort();
    if (address === "/script.js") return route.fulfill({contentType:"text/javascript",body:bundle});
    if (address === "/style.css") return route.fulfill({contentType:"text/css",body:css});
    if (address === "/loans" || address === "/loans/servicing/facility-1") return route.fulfill({contentType:"text/html", body:'<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/style.css"></head><body><div id="app"></div><script src="/script.js"></script></body></html>'});
    if (address === "/storage/receipt" && route.request().method() === "PUT") {uploads++; return route.fulfill({body:""});}
    if (!address.startsWith("/api/v1/")) return route.abort();
    expect(route.request().headers().authorization).toBe("Bearer fixture");
    const apiPath = address.slice(7);
    calls.push(apiPath);
    const json = (data:unknown) => route.fulfill({json:data});
    const ledger = () => ({
      as_of:today,summary:{scheduled_cents:110000,paid_cents:credited?10000:0,remaining_scheduled_cents:credited?100000:110000,past_due_cents:110000,past_due_count:1,next_due_date:installment.due_date,next_due_cents:110000},
      installments:[{...installment,paid_cents:credited?10000:0,remaining_cents:credited?100000:110000}],
      history:credited?[receipt]:[],ach:{eligible:linked,plan_id:plan?.id || null,status:plan?.status || "not_configured",production_term_sheet_id:linked ? agreementId : null, production_term_sheet_version:linked ? 2 : null,
        next_action:scenario === "dealer-agreement" ? "prepare_dealer_agreement" : scenario === "manual-only" ? "record_manual_payment" : null,
        agreements:linked || scenario === "manual-only" ? [] : [{production_term_sheet_id:agreementId,version:2,creditor_name:"Test funder",agreement_reference:"Executed agreement 481",eligible:!needsAgreement}]},
    });
    if (apiPath === "/production-packages/resolve") {
      expect(scenario).toBe("dealer-agreement");
      expect(route.request().postDataJSON()).toEqual({profile_id:loan.profile_id});
      return json({id:"dealer-package", final_package_id:"previous-final-package"});
    }
    if (apiPath === "/servicing/loans") return json({as_of:today,total:1,items:[loan],summary:{loan_count:1,active_loan_count:1,client_count:1,outstanding_principal_cents:1200000,overdue_count:1,past_due_cents:110000,due_this_month_cents:110000}});
    if (apiPath === "/servicing/loans/facility-1") return json({...loan, executed_contracts:filed, bucket:{...loan.bucket,href:scenario === "file-bucket" ? null : loan.bucket.href}});
    if (apiPath === "/application-profiles/company-1/evidence") return json({files:[
      {id:"b-file",bucket_id:"bucket-1",file_name:"Appraisal.pdf",content_type:"application/pdf"},
      {id:"other-file",bucket_id:"other-bucket",file_name:"Other file.pdf",content_type:"application/pdf"},
    ]});
    if (apiPath.endsWith("/contract-files")) return json({as_of:today,has_more:false,items:[{id:"signed-pdf",file_name:"Executed guaranty.pdf"}]});
    if (apiPath.endsWith("/filed-contracts")) {
      expect(route.request().postDataJSON()).toMatchObject({bucket_file_id:"signed-pdf",title:"Executed guaranty",executed_on:"2026-10-01"});
      filed.push({...loan.executed_contracts[0],id:"external-guaranty",title:"Executed guaranty"});
      return json({});
    }
    if (apiPath.endsWith("/payments")) return json(ledger());
    if (apiPath === "/servicing/loans/facility-1/receipt-files/upload-init") return json({file_id:"proof-1",upload_url:origin+"/storage/receipt"});
    if (apiPath === "/servicing/loans/facility-1/receipt-files/complete") return json({id:"proof-1"});
    if (apiPath.endsWith("/manual-payments")) {
      posts.push(route.request().postDataJSON()); credited=true;
      if (posts.length === 1) return route.abort("connectionreset");
      return json(ledger());
    }
    if (apiPath === "/proof/receipt-1" || apiPath === "/offers/1/document") return route.fulfill({contentType:"application/pdf",body:"%PDF-1.4\n%%EOF"});
    if (apiPath === "/contracts/1") return json({url:"https://files.example.test/executed.pdf"});
    if (apiPath.endsWith("/ach-agreement")) {
      expect(apiPath).toBe("/servicing/loans/facility-1/ach-agreement");
      expect(route.request().postDataJSON()).toEqual({production_term_sheet_id:agreementId});
      linked = true; return json(ledger());
    }
    if (apiPath.endsWith("/payments/summary") || apiPath.endsWith("/private-plan-preview")) {
      expect(url.searchParams.get("production_term_sheet_id")).toBe(agreementId);
      if (apiPath.endsWith("/payments/summary")) return json({private_funding_eligible:true,private_plan:plan,servicing_authorities:[],permissions:{can_manage_private_schedule:true}});
      return json({eligible:true,production_term_sheet_id:agreementId,production_term_sheet_version:scenario === "newer-term" ? 3 : 2,installments:[],installment_count:12});
    }
    if (apiPath.endsWith("/private-plans/from-term-sheet")) {
      expect(route.request().postDataJSON()).toMatchObject({production_term_sheet_id:agreementId,agreement_reference:"Executed agreement 481"});
      plan={id:"plan-for-facility",status:"draft",production_term_sheet_id:agreementId,production_term_sheet_version:2,installments:[],record_version:1,activation_blockers:["Awaiting borrower authorization"]};
      return json({});
    }
    if (apiPath === "/private-payment-plans/plan-for-facility/send-authorization") return json({});
    throw Error("Unexpected request " + apiPath);
  });
  return {calls,posts,get uploads(){return uploads;}};
}

test("portfolio opens a funded loan with records and an idempotent, PDF-backed manual payment",async({page})=>{
  const f=await setup(page);
  await page.goto(origin+"/loans");
  await page.getByRole("link",{name:"Pilot Hotel"}).click();
  await expect(page.getByRole("link",{name:"Hotel closing documents"})).toHaveAttribute("href",loan.bucket.href);
  await expect(page.getByRole("link",{name:"Review coverage plan"})).toHaveAttribute("href",loan.refinance.coverage_plan_href);
  await expect(page.getByRole("link",{name:"View debt schedule"})).toHaveAttribute("href",loan.refinance.debt_schedule_href);
  const schedule = page.getByRole("group",{name:"Repayment schedule columns"});
  await schedule.focus();
  await expect(schedule).toBeFocused();
  if (await schedule.evaluate(el => el.scrollWidth > el.clientWidth)) {
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => schedule.evaluate(el => el.scrollLeft)).toBeGreaterThan(0);
  }
  await expect(page.getByText("Prior lender")).toBeVisible();
  await page.getByRole("button",{name:"Get Servicing agreement PDF"}).click();
  await expect(page.getByRole("link",{name:"Open PDF"})).toHaveAttribute("href","https://files.example.test/executed.pdf");
  await page.getByRole("button",{name:"Report payment for installment 1"}).click();
  const record=page.getByRole("button",{name:"Record manual payment"});
  await page.getByLabel("Payment reference").fill("CK-194");
  await expect(record).toBeDisabled();
  await page.getByLabel("Amount received ($)").fill("100");
  await page.getByLabel("Receipt or payment proof (PDF)").setInputFiles({name:"receipt.pdf",mimeType:"application/pdf",buffer:Buffer.from("%PDF-1.4\n%%EOF")});
  await record.click();
  const retry=page.getByRole("button",{name:"Retry same receipt"});
  await expect(retry).toBeEnabled();
  await expect(page.getByLabel("Payment reference")).toBeDisabled();
  await retry.click();
  await expect(page.getByText("Manual payment recorded for installment 1.")).toBeVisible();
  await expect(page.getByText("CK-194",{exact:true})).toBeVisible();
  expect(f.uploads).toBe(1);
  expect(f.posts).toHaveLength(2);
  expect(f.posts[0]).toEqual(f.posts[1]);
  expect(f.posts[0]).toMatchObject({amount_cents:10000,received_on:today,reference:"CK-194",pdf_bucket_file_id:"proof-1"});
  const pending=page.waitForEvent("download");
  await page.getByRole("button",{name:"Get Receipt CK-194 PDF"}).click();
  expect((await pending).suggestedFilename()).toBe("Receipt CK-194.pdf");
  expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1)).toBeTruthy();
});

test("another term version cannot control this loan's ACH", async({page})=>{
  await setup(page,"newer-term");
  await page.goto(origin+"/loans/servicing/facility-1");
  await page.getByRole("button",{name:"Plaid ACH",exact:true}).click();
  await expect(page.getByText(/agreement version differs from the one linked to this loan/i)).toBeVisible();
  await expect(page.getByRole("button",{name:/create .*schedule/i})).toHaveCount(0);
});

test("client terms can link an executed agreement and request the borrower's authorization for the exact plan",async({page})=>{
  const f=await setup(page,"client-terms");
  await page.goto(origin+"/loans/servicing/facility-1");
  await page.getByRole("button",{name:"Plaid ACH",exact:true}).click();
  await page.getByLabel("Executed servicing agreement").selectOption("agreement-on-file");
  await page.getByRole("button",{name:"Link agreement to loan"}).click();
  await page.getByPlaceholder("Signed agreement or document ID").fill("Executed agreement 481");
  await page.getByRole("button",{name:"Create draft schedule"}).click();
  await expect(page.getByRole("button",{name:"Review activation"})).toBeDisabled();
  await page.getByRole("button",{name:"Send authorization request"}).click();
  await expect(page.getByText("Secure schedule authorization request sent to the client.")).toBeVisible();
  expect(f.calls.filter(p=>p.includes("send-authorization"))).toEqual(["/private-payment-plans/plan-for-facility/send-authorization"]);
});

test("staff can browse a file-scoped bucket and file a signed PDF from it",async({page})=>{
  await setup(page,"file-bucket");
  await page.goto(origin+"/loans/servicing/facility-1");
  await page.getByRole("button",{name:"Browse files"}).click();
  await expect(page.getByText("Appraisal.pdf",{exact:true})).toBeVisible();
  await expect(page.getByText("Other file.pdf",{exact:true})).toHaveCount(0);
  await page.getByRole("button",{name:"File an executed PDF"}).click();
  const form=page.getByRole("form",{name:"File an executed contract"});
  await form.getByRole("combobox").selectOption("signed-pdf");
  await form.getByLabel("Execution date").fill("2026-10-01");
  await form.getByRole("button",{name:"File executed contract"}).click();
  await expect(page.getByRole("button",{name:"Get Executed guaranty PDF"})).toBeVisible();
});

test("ACH opens the dealer package only when requested and keeps other borrowers on their own installment schedule", async ({page}) => {
  const dealer = await setup(page, "dealer-agreement");
  await page.goto(origin+"/loans/servicing/facility-1");
  await page.getByRole("button",{name:"Plaid ACH",exact:true}).click();
  await expect(page.getByLabel("Executed servicing agreement")).toHaveCount(0);
  expect(dealer.calls).not.toContain("/production-packages/resolve");
  await page.getByRole("button",{name:"Open dealer production package"}).click();
  await expect(page).toHaveURL(origin+"/production-package/dealer-package");
  expect(dealer.calls.filter(path=>path === "/production-packages/resolve")).toHaveLength(1);
  await page.unrouteAll();
  const manual = await setup(page, "manual-only");
  await page.goto(origin+"/loans/servicing/facility-1");
  await page.getByRole("button",{name:"Plaid ACH",exact:true}).click();
  await expect(page.getByRole("button",{name:"Open dealer production package"})).toHaveCount(0);
  await page.getByRole("button",{name:"Open installment schedule"}).click();
  await expect(page.getByRole("button",{name:"Schedule",exact:true})).toBeFocused();
  await page.getByRole("button",{name:"Report payment for installment 1"}).click();
  await expect(page.getByLabel("Receipt or payment proof (PDF)")).toBeVisible();
  expect(manual.calls).not.toContain("/production-packages/resolve");
});

test("a partner cannot load the portfolio or servicing data",async({page})=>{
  const {calls}=await setup(page);
  for(const route of ["/loans","/loans/servicing/facility-1"]) {
    await page.goto(origin+route+"?partner");
    await expect(page.getByText("Loan servicing is available to underwriting staff.")).toBeVisible();
  }
  expect(calls).toEqual([]);
});
