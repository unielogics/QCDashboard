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
  terms_documents:["collateral_schedule", "investment_closing_costs"].map(kind => ({
    kind, version:2, term_sheet_id:"term-1", term_kind:"application_term_sheet", filename:kind+"-v2.pdf",
    download_path:"/servicing/loans/facility-1/terms-documents/"+kind+".pdf",
  })),
  paid_off_debts:[{label:"Prior lender",amount_cents:200000}],
  refinance:{days_to_maturity:304, notes:[], coverage_plan_href:"/files/1/workspace?tool=coverage", debt_schedule_href:"/files/1/workspace?tool=forms&kind=debt_schedule&view=worksheet&debtId=debt-1"},
};
const installment = {id:"i-1",sequence:1,due_date:"2026-11-01",amount_cents:110000,remaining_cents:110000,paid_cents:0,status:"overdue",days_past_due:30,can_record_manual:true};
const contractHash = "a".repeat(64), scheduleHash = "b".repeat(64);
const today = "2026-12-01";
let bundle: string, css: string;
test.beforeAll(async () => {
  const root = process.cwd();
  const resolve = createRequire(path.join(root,"package.json"));
  const esbuild = createRequire(createRequire(resolve.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const result = await esbuild.build({stdin:{resolveDir:root,loader:"tsx",contents:[
    "import React from 'react'; import {createRoot} from 'react-dom/client'; import {QueryClient,QueryClientProvider} from '@tanstack/react-query';",
    "import Portfolio from '@/app/loans/page'; import Detail from '@/app/loans/servicing/[id]/page'; import '@/app/globals.css'; import '@/app/app-extras.css';",
    "import {ClientPaymentsPanel} from '@/components/client/ClientPaymentsPanel';",
    "const qc=new QueryClient({defaultOptions:{queries:{retry:false}}}); createRoot(document.getElementById('app')).render(<QueryClientProvider client={qc}>{location.pathname==='/room-payments'?<ClientPaymentsPanel token='test-room' passcode='sample-pass' defaultPayerName='Avery Carter'/>:location.pathname==='/loans'?<Portfolio/>:<Detail params={{id:'facility-1'}}/>}</QueryClientProvider>);",
  ].join("\n")},write:false,outdir:"bundle",bundle:true,format:"iife",platform:"browser",jsx:"automatic",
    alias:{"@":path.join(root,"src")},external:["/images/*","/fonts/*","/icons/*","node:module","node:fs","node:fs/promises","node:url","node:path","@napi-rs/canvas"],define:{"process.env.NODE_ENV":'"production"', "process.env.NEXT_PUBLIC_API_URL":JSON.stringify(origin)},
    plugins:[{name:"signed-test-session",setup(build: {onResolve:Function; onLoad:Function}) {
      build.onResolve({filter:/^@\/components\/loan-portal\/CustomerPortalSettings$/},()=>({path:"CustomerPortalSettings",namespace:"qa-loan-tools"}));
      build.onResolve({filter:/^@\/components\/loans\/(LoanCollectionPolicy|LoanCommunications|LoanEconomics)$/},(a:{path:string})=>({path:a.path.split("/").at(-1),namespace:"qa-loan-tools"}));
      build.onLoad({filter:/.*/,namespace:"qa-loan-tools"},(a:{path:string})=>({resolveDir:root,loader:"tsx",contents:`export function ${a.path}({loan}){return <div data-testid="${a.path}">${a.path} for {loan.id}</div>}`}));
      build.onResolve({filter:/^react-plaid-link$/},()=>({path:"plaid",namespace:"qa-plaid"}));
      build.onLoad({filter:/.*/,namespace:"qa-plaid"},()=>({contents:"export const usePlaidLink=()=>({ready:false,open:()=>{}});"}));
      build.onResolve({filter:/^next\/navigation$/},()=>({path:"navigation",namespace:"qa-router"}));
      build.onLoad({filter:/.*/,namespace:"qa-router"},()=>({contents:"export const useRouter=()=>({push:path=>history.pushState(null,'',path)});"}));
      build.onResolve({filter:/^(@\/hooks\/useApi|next\/link)$/},(a:{path:string})=>({path:a.path,namespace:"session"}));
      build.onLoad({filter:/.*/,namespace:"session"},(a:{path:string})=>({resolveDir:root,loader:"tsx",contents:a.path==="next/link"
        ? "export default function Link({href,children,...props}){return <a href={href} {...props}>{children}</a>}"
        : "import {api} from '@/lib/api';export const useAuthedApi=()=>((p,o)=>api(p,{...o,retryDelaysMs:[],authToken:'fixture'})); export const useCurrentUser=()=>({authReady:true,authScope:'fixture',data:{id:'staff-1',role:location.search.includes('partner')?'dealer_partner':'loan_exec',name:'Desk Staff',email:'staff@example.test'}});"}));
    }}],
  });
  bundle = result.outputFiles.find((f:{path:string})=>f.path.endsWith(".js")).text;
  css = result.outputFiles.find((f:{path:string})=>f.path.endsWith(".css")).text;
});

async function setup(page:Page, scenario: "normal" | "newer-term" | "client-terms" | "file-bucket" | "dealer-agreement" | "manual-only" | "filed-ach" | "middesk-monitoring" | "payments-paused" | "transfer-unavailable" = "normal") {
  const calls: string[] = [];
  const posts: Record<string,unknown>[] = [];
  const receipt = {id:"receipt-1",installment_id:"i-1",method:"manual",amount_cents:10000,status:"posted",date:today,reference:"CK-194",proof_path:"/proof/receipt-1"};
  const agreementId = scenario === "client-terms" ? "agreement-on-file" : loan.term_sheet_id;
  const needsAgreement = scenario === "dealer-agreement" || scenario === "manual-only" || scenario === "filed-ach";
  let linked = scenario !== "client-terms" && !needsAgreement;
  const paymentsPaused = scenario === "payments-paused";
  const transferUnavailable = scenario === "transfer-unavailable";
  const permissions = {
    can_manage_private_schedule: !paymentsPaused,
    can_stop_private_schedule: true,
    can_send_authorization: !paymentsPaused && !transferUnavailable,
  };
  let plan: Record<string, unknown> | null = paymentsPaused || transferUnavailable ? {
    id: "plan-for-facility", status: paymentsPaused ? "active" : "draft",
    production_term_sheet_id: agreementId, production_term_sheet_version: 2,
    creditor_name: "Fixture Capital", total_amount: 1100, installment_count: 1, record_version: 1,
    installments: [{sequence: 1, due_date: "2027-01-01", amount_cents: 110000, status: "scheduled"}],
    activation_blockers: ["ACH processing unavailable"],
  } : null;
  const filed = [...loan.executed_contracts];
  let credited = false;
  let uploads = 0;
  let monitorEnabled = true;
  const researchRun = {
    id: "existing-verified-run", fixture: "corporation", include_ein: true, status: "completed",
    created_at: "2026-12-09T18:00:00Z", updated_at: "2026-12-09T18:01:00Z", findings: [],
  };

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
    if (apiPath === "/loan-portal/staff") return route.fulfill({json:{items:[]}});
    calls.push(apiPath);
    const json = (data:unknown) => route.fulfill({json:data});
    const ledger = () => ({
      as_of:today,summary:{scheduled_cents:110000,paid_cents:credited?10000:0,remaining_scheduled_cents:credited?100000:110000,past_due_cents:110000,past_due_count:1,next_due_date:installment.due_date,next_due_cents:110000},
      installments:[{...installment,paid_cents:credited?10000:0,remaining_cents:credited?100000:110000}],
      history:credited?[receipt]:[],ach:{eligible:linked,plan_id:plan?.id || null,status:plan?.status || "not_configured",production_term_sheet_id:linked ? agreementId : null, production_term_sheet_version:linked ? 2 : null,
        next_action:scenario === "filed-ach" ? (plan ? "manage_filed_plan" : "review_filed_agreement") : scenario === "dealer-agreement" ? "prepare_dealer_agreement" : scenario === "manual-only" ? "record_manual_payment" : null,
        agreements:linked || scenario === "manual-only" ? [] : [{production_term_sheet_id:agreementId,version:2,creditor_name:"Test funder",agreement_reference:"Executed agreement 481",eligible:!needsAgreement}]},
    });
    if (scenario === "filed-ach" && apiPath.endsWith("/filed-ach-preview")) return json({
      eligible:true,blockers:[],borrower_name:"Pilot Hotel",creditor_name:"Fixture Capital",funder_type:"private_funder",external_creditor:true,
      contracts:[{id:"filed-1",title:"Executed financing agreement",executed_on:"2026-10-01",sha256:contractHash}],
      authorities:[{id:"authority-1",payee_name:"Fixture Servicing",settlement_destination_ref:"Approved destination"}],
      installments:[{sequence:1,due_date:"2027-01-01",amount_cents:110000}],schedule_sha256:scheduleHash,plan_id:plan?.id || null,plan_status:plan?.status || null,
    });
    if (scenario === "filed-ach" && apiPath.endsWith("/payments/summary")) {
      expect(url.searchParams.get("servicing_facility_id")).toBe(loan.id);
      return json({private_funding_eligible:true,private_plan:plan,servicing_authorities:[],permissions});
    }
    if (apiPath.endsWith("/filed-contracts/filed-1/document")) return route.fulfill({contentType:"application/pdf",body:"%PDF-1.4\n%%EOF"});
    if (apiPath.endsWith("/filed-ach-plan")) {
      expect(scenario).toBe("filed-ach");
      posts.push(route.request().postDataJSON());
      plan={id:"plan-for-facility",status:"draft",record_version:1,servicing_facility_id:loan.id,filed_contract_id:"filed-1",creditor_name:"Fixture Capital",total_amount:1100,installment_count:1,installments:[],activation_blockers:["Awaiting borrower authorization"]};
      return json({plan_id:plan.id,status:plan.status,record_version:1});
    }
    if (apiPath === "/production-packages/resolve") {
      expect(scenario).toBe("dealer-agreement");
      expect(route.request().postDataJSON()).toEqual({profile_id:loan.profile_id});
      return json({id:"dealer-package", final_package_id:"previous-final-package"});
    }
    if (apiPath === "/servicing/loans") return json({as_of:today,total:1,items:[loan],summary:{loan_count:1,active_loan_count:1,client_count:1,outstanding_principal_cents:1200000,overdue_count:1,past_due_cents:110000,due_this_month_cents:110000}});
    if (apiPath === "/servicing/loans/facility-1") return json({...loan, executed_contracts:filed, bucket:{...loan.bucket,href:scenario === "file-bucket" ? null : loan.bucket.href}});
    if (apiPath === "/application-profiles/" + loan.profile_id + "/middesk") {
      expect(scenario).toBe("middesk-monitoring");
      expect(route.request().method()).toBe("GET");
      return json({
        visible: true, enabled: true, runs: [researchRun],
        monitoring: {
          enabled: monitorEnabled, configured: true, can_check: true, run_id: researchRun.id,
          last_run_at: researchRun.created_at, last_checked_at: "2027-01-09T18:00:00Z",
          next_check_at: monitorEnabled ? "2027-02-09T18:00:00Z" : null, check_in_progress: false,
          checks: [{
            id: "monitoring-check-1", checked_at: "2027-01-09T18:00:00Z", trigger: "scheduled", status: "changed", error: null,
            changes: [{
              key: "registration", label: "Registration status",
              before: { status: "passed", detail: "Registration active" }, after: { status: "needs_review", detail: "Registration suspended" },
            }],
          }],
        },
      });
    }
    if (apiPath === "/application-profiles/" + loan.profile_id + "/middesk/monitoring") {
      expect(scenario).toBe("middesk-monitoring");
      expect(route.request().method()).toBe("PATCH");
      expect(route.request().postDataJSON()).toEqual({ enabled: false, run_id: researchRun.id });
      monitorEnabled = false;
      return json({
        enabled: false, configured: true, can_check: true, run_id: researchRun.id,
        last_run_at: researchRun.created_at, last_checked_at: "2027-01-09T18:00:00Z",
        next_check_at: null, check_in_progress: false, checks: [],
      });
    }
    if (apiPath === "/application-profiles/company-1/evidence") return json({files:[
      {id:"b-file",bucket_id:"bucket-1",file_name:"Appraisal.pdf",content_type:"application/pdf"},
      {id:"other-file",bucket_id:"other-bucket",file_name:"Other file.pdf",content_type:"application/pdf"},
    ]});
    if (apiPath.endsWith("/contract-files")) return json({as_of:today,has_more:false,items:[{id:"signed-pdf",file_name:"Executed guaranty.pdf",created_at:"2026-10-01T12:00:00Z",preview_path:"/application-profiles/company-1/evidence/files/signed-pdf/url"}]});
    if (apiPath === "/application-profiles/company-1/evidence/files/signed-pdf/url") return json({url:origin+"/signed-pdf",expires_in:60});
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
    if (loan.terms_documents.some(doc => doc.download_path === apiPath)) return route.fulfill({contentType:"application/pdf",body:"%PDF-1.4\n%%EOF"});
    if (apiPath === "/contracts/1") return json({url:"https://files.example.test/executed.pdf"});
    if (apiPath.endsWith("/ach-agreement")) {
      expect(apiPath).toBe("/servicing/loans/facility-1/ach-agreement");
      expect(route.request().postDataJSON()).toEqual({production_term_sheet_id:agreementId});
      linked = true; return json(ledger());
    }
    if (apiPath.endsWith("/payments/summary") || apiPath.endsWith("/private-plan-preview")) {
      expect(url.searchParams.get("production_term_sheet_id")).toBe(agreementId);
      if (apiPath.endsWith("/payments/summary")) return json({private_funding_eligible:!paymentsPaused,private_plan:plan,servicing_authorities:[],permissions});
      return json({eligible:true,production_term_sheet_id:agreementId,production_term_sheet_version:scenario === "newer-term" ? 3 : 2,installments:[],installment_count:12});
    }
    if (apiPath.endsWith("/private-plans/from-term-sheet")) {
      expect(route.request().postDataJSON()).toMatchObject({production_term_sheet_id:agreementId,agreement_reference:"Executed agreement 481"});
      plan={id:"plan-for-facility",status:"draft",production_term_sheet_id:agreementId,production_term_sheet_version:2,installments:[],record_version:1,activation_blockers:["Awaiting borrower authorization"]};
      return json({});
    }
    if (apiPath === "/private-payment-plans/plan-for-facility/send-authorization") return json({});
    if (apiPath === "/private-payment-plans/plan-for-facility/pause" || apiPath === "/private-payment-plans/plan-for-facility/cancel") {
      expect(paymentsPaused).toBe(true);
      const recordVersion = plan?.record_version as number;
      expect(route.request().postDataJSON()).toEqual({ expected_record_version: recordVersion, reason: null, idempotency_key: expect.any(String) });
      plan = { ...plan, record_version: recordVersion + 1, status: apiPath.endsWith("/pause") ? "paused" : "cancelled" };
      return json({});
    }
    throw Error("Unexpected request " + apiPath);
  });
  return {calls,posts,get uploads(){return uploads;}};
}

test("both funded schedules download from the loan's closing version",async({page})=>{
  const fixture = await setup(page);
  await page.goto(origin+"/loans/servicing/facility-1");
  for (const [index, title] of ["Collateral schedule", "Investment and closing costs"].entries()) {
    const downloadEvent = page.waitForEvent("download");
    await page.getByRole("button",{name:`Download ${title}, version 2, PDF`}).click();
    const download = await downloadEvent;
    expect(download.suggestedFilename()).toBe(loan.terms_documents[index].filename);
    expect(fixture.calls).toContain(loan.terms_documents[index].download_path);
  }
});

async function openLoanSection(page: Page, name: string) {
  const workspace = page.getByRole("tablist", { name: "Loan workspace" });
  await expect(workspace).toBeVisible();
  const tab = workspace.getByRole("tab", { name, exact: true });
  if (await tab.isVisible()) {
    await tab.click();
  } else {
    await page.getByRole("button", { name: "More loan sections" }).click();
    await page.getByRole("menuitem", { name, exact: true }).click();
  }
  await expect(tab).toHaveAttribute("aria-selected", "true");
  await expect(tab).toBeVisible();
}

test("loan workspace opens each tool, lists from earnings and closes to the portfolio", async ({page}) => {
  await setup(page);
  await page.goto(origin+"/loans/servicing/facility-1");
  const workspace = page.getByRole("tablist", {name:"Loan workspace"});
  await expect(workspace.getByRole("tab", {name:"Payments", exact:true})).toBeVisible();
  const restricted = /Investor|Customer access|Wire & ACH instructions/i;
  await expect(workspace.getByRole("tab", {name:restricted})).toHaveCount(0);
  for (const [label, component] of [["Reminders & late fees", "LoanCollectionPolicy"], ["Communications", "LoanCommunications"], ["Earnings & fees", "LoanEconomics"]]) {
    await openLoanSection(page, label);
    await expect(page.getByTestId(component)).toBeVisible();
    await expect(page.getByTestId(component)).toContainText("facility-1");
  }
  await workspace.getByRole("tab", {name:"Payments", exact:true}).click();
  await page.getByRole("button", {name:"Actions", exact:true}).click();
  await expect(page.getByRole("menuitem", {name:restricted})).toHaveCount(0);
  await page.getByRole("menuitem", {name:"List for sale", exact:true}).click();
  await expect(page.getByRole("menu", {name:"Actions", exact:true})).toHaveCount(0);
  await expect(workspace.getByRole("tab", {name:"Earnings & fees", exact:true})).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("LoanEconomics")).toBeVisible();
  await page.getByRole("button", {name:"Close loan and return to portfolio", exact:true}).click();
  await expect(page).toHaveURL(origin+"/loans");
});

test("payment history distinguishes noncash credits, wire allocations and ACH", async ({page}) => {
  await setup(page);
  await page.route(origin+"/api/v1/servicing/loans/facility-1/payments", route => route.fulfill({json:{
    as_of:today,summary:{scheduled_cents:110000,paid_cents:10000,remaining_scheduled_cents:100000,past_due_cents:100000,past_due_count:1,next_due_date:installment.due_date,next_due_cents:100000},
    installments:[{...installment,paid_cents:10000,remaining_cents:100000}],
    history:[{id:"credit-1",installment_id:installment.id,method:"client_credit",amount_cents:5000,credited_cents:5000,status:"credited",date:today,reference:"Service courtesy"},
      {id:"wire-1",installment_id:installment.id,method:"wire",amount_cents:5000,credited_cents:5000,status:"received",date:today,reference:"Wire-123",component:"interest"}],
    ach:{eligible:false,plan_id:null,status:"not_configured",production_term_sheet_id:null,production_term_sheet_version:null},
  }}));
  await page.goto(origin+"/loans/servicing/facility-1");
  await expect(page.getByText("Payments & credits applied",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Payment history",exact:true}).click();
  const entry = page.getByRole("row").filter({hasText:"Service courtesy"});
  await expect(entry).toContainText("Client credit · noncash");
  await expect(entry).not.toContainText("Plaid ACH");
  await expect(entry.getByRole("button",{name:/receipt|proof/i})).toHaveCount(0);
  const wire = page.getByRole("row").filter({hasText:"Wire-123"});
  await expect(wire).toContainText("Interest allocation · Installment 1");
  await expect(wire).not.toContainText("Plaid ACH");
});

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

test("staff can pause and cancel an existing ACH schedule with dispatch disabled", async ({page}) => {
  const fixture = await setup(page, "payments-paused");
  await page.goto(origin + "/loans/servicing/facility-1");
  await page.getByRole("button", {name: "Plaid ACH", exact: true}).click();
  await expect(page.getByRole("table")).toContainText("$1,100");
  const pause = page.getByRole("button", {name: "Pause future installments"});
  const cancel = page.getByRole("button", {name: "Cancel future installments", exact: true});
  await pause.click();
  await page.getByRole("dialog").getByRole("button", {name: "Pause schedule"}).click();
  await expect(page.getByText("Future unclaimed installments paused.")).toBeVisible();
  await expect(pause).toHaveCount(0);
  await expect(page.getByRole("button", {name: "Review activation"})).toHaveCount(0);
  await expect(page.getByRole("button", {name: "Send authorization request"})).toHaveCount(0);
  await cancel.click();
  await page.getByRole("dialog").getByRole("button", {name: "Cancel future installments", exact: true}).click();
  await expect(page.getByText("Future unclaimed installments permanently cancelled.")).toBeVisible();
  await expect(cancel).toHaveCount(0);
  expect(fixture.calls.filter(path => path.startsWith("/private-payment-plans/"))).toEqual([
    "/private-payment-plans/plan-for-facility/pause",
    "/private-payment-plans/plan-for-facility/cancel",
  ]);
});

test("a draft keeps its schedule visible when Plaid authorization is unavailable", async ({page}) => {
  const fixture = await setup(page, "transfer-unavailable");
  await page.goto(origin + "/loans/servicing/facility-1");
  await page.getByRole("button", {name: "Plaid ACH", exact: true}).click();
  await expect(page.getByRole("table")).toContainText("$1,100");
  await expect(page.getByRole("button", {name: "Cancel future installments", exact: true})).toBeVisible();
  await expect(page.getByRole("button", {name: "Send authorization request"})).toHaveCount(0);
  expect(fixture.calls.some(path => path.endsWith("/send-authorization"))).toBe(false);
});

test("staff can browse a file-scoped bucket and file a signed PDF from it",async({page})=>{
  await setup(page,"file-bucket");
  await page.goto(origin+"/loans/servicing/facility-1");
  await page.getByRole("button",{name:"Browse files"}).click();
  await expect(page.getByText("Appraisal.pdf",{exact:true})).toBeVisible();
  await expect(page.getByText("Other file.pdf",{exact:true})).toHaveCount(0);
  await page.getByRole("button",{name:"File an executed PDF"}).click();
  const form=page.getByRole("form",{name:"File an executed contract"});
  await form.getByRole("button",{name:"Executed PDF",exact:true}).click();
  const picker=page.getByRole("dialog",{name:"Executed PDF file picker"});
  await picker.getByRole("option",{name:/Executed guaranty\.pdf/}).click();
  await picker.getByRole("button",{name:"Use file",exact:true}).click();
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


test("filed private funding requires staff verification of this PDF, authority and schedule before requesting the borrower mandate", async ({page}) => {
  const f = await setup(page,"filed-ach");
  await page.goto(origin+"/loans/servicing/facility-1");
  await page.getByRole("button",{name:"Plaid ACH",exact:true}).click();
  await expect(page.getByText("Review the filed agreement",{exact:true})).toBeVisible();
  await page.getByLabel("Filed executed agreement").selectOption("filed-1");
  const pdf=page.waitForEvent("download");
  await page.getByRole("button",{name:"Get Executed financing agreement PDF"}).click();
  expect((await pdf).suggestedFilename()).toBe("Executed financing agreement.pdf");
  await page.getByLabel("Collection authority").selectOption("authority-1");
  const verify=page.getByRole("group",{name:"Verify the signed agreement"});
  const submit=verify.getByRole("button",{name:"Create draft ACH schedule"});
  await expect(submit).toBeDisabled();
  for(const box of await verify.getByRole("checkbox").all()) await box.check();
  await submit.click();
  await expect(page.getByRole("button",{name:"Review activation"})).toBeDisabled();
  await page.getByRole("button",{name:"Send authorization request"}).click();
  expect(f.posts).toHaveLength(1);
  expect(f.posts[0]).toMatchObject({contract_id:"filed-1",expected_contract_sha256:contractHash,expected_schedule_sha256:scheduleHash,
    borrower_name:"Pilot Hotel",creditor_name:"Fixture Capital",funder_type:"private_funder",servicing_authority_id:"authority-1",attest_parties:true,attest_fixed_schedule:true,attest_private_funding:true});
  expect(f.calls.some(path=>path.endsWith("/private-plan-preview") || path.endsWith("/activate"))).toBe(false);
});


test("the room binds the signed mandate, PDF and OAuth selection to one facility", async ({page}) => {
  const writes: Record<string,unknown>[] = [];
  let connected = true;
  let accountSubtype: "checking" | null = "checking";
  const authorizationHash = "c".repeat(64);
  const options = ["A","B"].map((suffix,index)=>({id:"plan-"+suffix,facility_id:"loan-"+suffix,version:index+1,status:"draft",
    creditor_name:"Creditor "+suffix,first_due_date:"2027-01-15",total_amount_cents:(index+1)*25000}));
  await page.route("**/*",async route=>{
    const path = new URL(route.request().url()).pathname;
    if (path === "/room-payments") return route.fulfill({contentType:"text/html",body:'<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/style.css"></head><body><div id="app"></div><script src="/script.js"></script></body></html>'});
    if (path === "/script.js") return route.fulfill({contentType:"text/javascript",body:bundle});
    if (path === "/style.css") return route.fulfill({contentType:"text/css",body:css});
    if (!path.startsWith("/api/v1/application-profiles/public/room/test-room/payments/")) return route.abort();
    const body=route.request().postDataJSON();
    expect(body.passcode).toBe("sample-pass");
    if (path.endsWith("/state")) {
      const plan=options.find(item=>item.id === body.private_plan_id) || options[0];
      const sha=plan===options[0]?contractHash:scheduleHash;
      return route.fulfill({json:{available:true,payments_enabled:true,private_funding_payments_enabled:true,ach_authorization_enabled:true,
        business_name:"Pilot Hotel",private_plan_options:options,funding_source:connected ? {id:"bank-1",status:"connected",owner_type:"business",ach_class:"CCD",account_mask:"1234",account_subtype:accountSubtype,business_account_attested:true} : null,
        private_plan:{...plan,authorization_text:"Synthetic mandate wording for "+plan.id,authorization_text_sha256:plan === options[1] ? authorizationHash : null,cadence:"monthly",schedule_sha256:sha,agreement_source:"filed_contract",filed_agreement:{facility_id:plan.facility_id,contract_id:"contract-"+plan.id,version:1,sha256:sha,executed_on:"2026-10-01",term_sheet_id:"term-"+plan.id,term_sheet_version:1},
          installments:[{id:"i-1",sequence:1,due_date:"2027-01-15",amount_cents:plan.total_amount_cents,status:"scheduled"}]}}});
    }
    if (path.endsWith("/plan-B/agreement")) return route.fulfill({contentType:"application/pdf",body:"%PDF-1.4\n%%EOF"});
    writes.push({path,...body});
    if (path.endsWith("/link-token")) return route.fulfill({json:{link_token:"fixture-test-token",exchange_required:true}});
    if (path.endsWith("/plan-B/authorize")) return route.fulfill({json:{}});
    throw new Error("Unexpected borrower write");
  });
  await page.goto(origin+"/room-payments");
  const selector=page.getByLabel("Loan payment schedule"), name=page.getByLabel("Type the authorized payer's full legal name");
  const acknowledge=page.getByLabel(/I reviewed the fixed schedule/);
  await expect(page.getByRole("heading",{name:"Loan payments",exact:true})).toBeVisible();
  await expect(page.getByText("The Success Fee Agreement is not ready.")).toHaveCount(0);
  await name.fill("Avery Carter");await acknowledge.check();
  await selector.selectOption("plan-B");
  await expect(name).toHaveValue("");await expect(acknowledge).not.toBeChecked();
  await expect(page.getByText("Synthetic mandate wording for plan-B",{exact:true})).toBeVisible();
  const download=page.waitForEvent("download");await page.getByRole("button",{name:"Download signed agreement"}).click();
  expect((await download).suggestedFilename()).toBe("QC-Signed-Loan-Agreement.pdf");
  await name.fill("Avery Carter");await acknowledge.check();await page.getByRole("button",{name:/Authorize fixed schedule/}).click();
  await expect.poll(()=>writes.length).toBe(1);
  expect(writes[0]).toMatchObject({path:expect.stringContaining("/plan-B/authorize"),schedule_sha256:scheduleHash,authorization_text_sha256:authorizationHash,typed_name:"Avery Carter",consent:true,funding_source_id:"bank-1"});
  accountSubtype = null;
  await page.reload();
  await expect(page.getByRole("button",{name:"Reconnect business bank"})).toBeEnabled();
  await expect(page.getByRole("button",{name:/Authorize fixed schedule/})).toHaveCount(0);
  connected=false;await page.reload();await expect(selector).toHaveValue("plan-B");
  await page.getByLabel(/I confirm the account I connect/).check();await page.getByRole("button",{name:"Connect business bank"}).click();
  await expect.poll(()=>writes.length).toBe(2);expect(writes[1]).toMatchObject({private_plan_id:"plan-B",purpose:"private_schedule"});
  await expect.poll(()=>page.evaluate(()=>sessionStorage.getItem("qc.room.plaid.payment_plan"))).toBe("plan-B");
  expect(await page.evaluate(()=>new URL(sessionStorage.getItem("qc.room.plaid.return")!).searchParams.get("private_plan_id"))).toBe("plan-B");
});

test("staff Loans continues monitoring on the exact funded profile", async ({ page }) => {
  const fixture = await setup(page, "middesk-monitoring");
  await page.goto(origin + "/loans/servicing/facility-1");
  const workspace = page.getByRole("tablist", { name: "Loan workspace" });
  await expect(workspace.getByRole("tab", { name: "Payments" })).toHaveAttribute("aria-selected", "true");
  expect(fixture.calls.some(call => call.endsWith("/middesk"))).toBe(false);
  await openLoanSection(page, "Extended Research");
  const monitor = page.getByRole("region", { name: "Monthly monitoring", exact: true });
  await expect(monitor).toContainText("Last research run");
  await expect(monitor).toContainText("Last monitoring check");
  await expect(monitor).toContainText(/Dec 9, 2026/);
  await expect(monitor).toContainText(/Jan 9, 2027/);
  await expect(monitor).toContainText(/Feb 9, 2027/);
  await expect(monitor).toContainText("Registration suspended");
  await expect(page.getByRole("button", { name: "Review search" })).toHaveCount(0);
  await monitor.getByRole("button", { name: "Pause monthly monitoring" }).click();
  await expect(monitor.getByRole("button", { name: "Resume monthly monitoring" })).toBeVisible();
  expect(fixture.calls.filter(call => call.includes("/middesk"))).toEqual([
    "/application-profiles/company-1/middesk",
    "/application-profiles/company-1/middesk/monitoring",
  ]);
});

test("broker role cannot access a servicing loan's monitoring tab or its profile", async ({ page }) => {
  const fixture = await setup(page);
  await page.goto(origin + "/loans/servicing/facility-1?partner");
  await expect(page.getByText("Loan servicing is available to underwriting staff.")).toBeVisible();
  await expect(page.getByRole("tab", { name: "Extended Research" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "More loan sections" })).toHaveCount(0);
  expect(fixture.calls).toEqual([]);
});
