import { test, expect, type Page, type TestInfo } from "@playwright/test";
import { createRequire } from "node:module";
import path from "node:path";
import type { LoanPolicy, StaffReport } from "@/lib/loanPortal";

// Isolated browser harness. Exercise the actual React views and authenticated API
// wrapper while intercepting every network request, including all file uploads.
const origin = "https://portal.test";
let js: string, css: string;
test.beforeAll(async ({ browser }) => {
  const bank = await browser.newPage();
  try {
    await bank.setContent("<h1>Sample wire confirmation</h1><p>Test only · Bank-123 · 2027-01-05 · $1,000.00</p>");
    pdf.buffer = await bank.pdf();
  } finally { await bank.close(); }
  const root = process.cwd();
  const resolve = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(resolve.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const result = await esbuild.build({
    stdin: { resolveDir: root, loader: "tsx", contents: [
      "import {createRoot} from 'react-dom/client'; import {QueryClient,QueryClientProvider} from '@tanstack/react-query';",
      "import Portal from '@/app/loan-portal/page'; import {StaffLoanPortal,PortfolioWires} from '@/components/loan-portal/StaffPortal';",
      "import {CustomerLoanMessages} from '@/components/loan-portal/CustomerLoanMessages';",
      "import Servicing from '@/app/loans/servicing/[id]/page';",
      "import '@/app/globals.css'; import '@/app/app-extras.css';",
      "const qc=new QueryClient();",
      "createRoot(document.getElementById('app')).render(<QueryClientProvider client={qc}><main className='content'>",
      " {location.pathname==='/access'?<Servicing params={{id:'first'}} searchParams={{view:new URLSearchParams(location.search).get('view')}}/>:",
      " location.pathname==='/messages'?<CustomerLoanMessages funding userId='customer'>Application inbox</CustomerLoanMessages>:location.pathname==='/staff'?<StaffLoanPortal id='first' userId='manager'/>:location.pathname==='/queue'?<PortfolioWires userId='manager'/>:<Portal/>}",
      "</main></QueryClientProvider>);",
    ].join("\n") }, write: false, outdir: "bundle", bundle: true, format: "iife", platform: "browser", jsx: "automatic",
    alias: { "@": path.join(root, "src") }, external: ["/images/*", "/fonts/*", "/icons/*", "node:*", "@napi-rs/canvas"],
    define: { "process.env.NODE_ENV": '"production"', "process.env.NEXT_PUBLIC_API_URL": JSON.stringify(origin) },
    plugins: [{ name: "portal-signed-fixture", setup(build: {onResolve: Function; onLoad: Function}) {
      build.onResolve({filter:/^next\/navigation$/}, () => ({path:"router", namespace:"navigation"}));
      build.onLoad({filter:/.*/, namespace:"navigation"}, () => ({contents:"export const useRouter=()=>({push:()=>{}});"}));
      build.onResolve({filter:/^@\/components\/loans\/(LoanPayments|LoanDocuments|LoanCollectionPolicy|LoanCommunications|LoanEconomics|LoanInvestorAccess|LoanInvestorDocuments|LoanMiddeskResearch)$/},
        (args: {path:string}) => ({path:args.path.split("/").at(-1),namespace:"other-loan-tools"}));
      build.onLoad({filter:/.*/,namespace:"other-loan-tools"}, (args: {path:string}) => ({
        contents:`export function ${args.path === "LoanDocuments" ? "LoanReferences" : args.path}(){return null;}`,
      }));
      build.onResolve({filter:/^(@\/hooks\/useApi|next\/link)$/}, (a: {path:string}) => ({ path:a.path, namespace:"session" }));
      build.onLoad({filter:/.*/,namespace:"session"}, (a: {path:string}) => ({resolveDir:root, loader:"tsx", contents:a.path==="next/link"
        ? "export default function Link({href,children}) {return <a href={href}>{children}</a>}"
        : `import {api} from '@/lib/api';
          const request=(p,o)=>api(p,{...o,retryDelaysMs:[],authToken:'fixture'});
          export const useAuthedApi=()=>request;
          export const useCurrentUser=()=>({data:location.pathname==='/access'
            ? {id:'manager',role:'super_admin',account_status:'active'} : {id:'customer'},authScope:'fixture'});
          export function useClientAccessDetail(){throw new Error('Unexpected account drawer')}
          export const useInviteClientAccess=useClientAccessDetail, useResendClientInvite=useClientAccessDetail,
            useRevokeClientSessions=useClientAccessDetail, useUpdateClientAccess=useClientAccessDetail;` }));
    }}],
  });
  js = result.outputFiles.find((f: {path:string}) => f.path.endsWith(".js")).text;
  css = result.outputFiles.find((f: {path:string}) => f.path.endsWith(".css")).text;
});

const loan = { id:"first", business_name:"Juniper Studio LLC", closing_reference:"QC-4821" };
const other = { id:"second", business_name:"Cedar Works", closing_reference:"QC-9835" };
const pdf: { name:string; mimeType:string; buffer:Buffer } = { name:"confirmation.pdf", mimeType:"application/pdf", buffer:Buffer.alloc(0) };
async function sampleImage(page: Page) {
  const raw = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 760;
    canvas.height = 386;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#f5f7fc"; ctx.fillRect(0, 0, 760, 386);
    ctx.fillStyle = "#183c73"; ctx.fillRect(0, 0, 760, 92);
    ctx.font = "bold 32px Arial"; ctx.fillStyle = "#fff"; ctx.fillText("Sample wire confirmation", 34, 58);
    ctx.fillStyle = "#152f4f"; ctx.font = "bold 52px Arial"; ctx.fillText("$1,000.00", 34, 176);
    ctx.font = "28px Arial"; ctx.fillText("Transfer date    Jan 5, 2027", 34, 235);
    ctx.fillText("Reference         Bank-123", 34, 280);
    ctx.fillStyle = "#5a6675"; ctx.font = "23px Arial"; ctx.fillText("TEST DATA  ·  No funds transferred", 34, 346);
    return canvas.toDataURL().split(",")[1];
  });
  return { name:"wire.png", mimeType:"image/png", buffer: Buffer.from(raw, "base64") };
}
const staffBase = "/loan-portal/staff/first";
const loanBase = "/loan-portal/loans/first";

async function fixture(page: Page, options: {
  existing?: boolean; processing?: boolean; retry?: boolean; paused?: boolean; unpublished?: boolean;
} = {}) {
  const posts: { url:string; body:string }[] = [];
  const customerDocuments = staffBase + "/customer-documents";
  const terms = {key:"terms", title:"Accepted loan terms", shared:false, version:"a".repeat(64)};
  let settings = {
    version:1, reporting_enabled:true, customer_reference:"LOAN-1A2B3C4D5E6F7890",
    wire:options.unpublished ? null : "Demo Bank\nWire routing: SAMPLE-WIRE", ach:null, updated_at:options.unpublished ? null : "2027-01-05T12:30:00Z",
  };
  const image = await sampleImage(page);
  let seen = false;
  const messages = [{id:"reply",body:"How can I help with your wire?",mine:false,seen:false,sent_at:"2027-01-05T12:00:00Z"}];
  let policy: LoanPolicy | null = { ready:true, version:1, allocation_order:["interest","principal","fees"],
    overdue_first:true, extra_principal_method:"keep_payment", agreement_reference:"Loan agreement § 3" };
  let report: StaffReport = {
    id:"report", amount_cents:100000, sent_on:"2027-01-05", reference:"Bank-123", transfer_method:"wire",
    extra_to_principal:false, status:"pending", submitted_at:"2027-01-05", proof_name:"wire.png",
    proof_path:staffBase + "/reports/report/proof", ach_status:options.processing ? "processing" : "held",
    note:null, received_cents:null, received_on:null, customer_name:"Alex Doe",
    bank_reference:null, staff_pdf_path:null, version:"version-1",
  };
  let submitted = !!options.existing, interrupted = false;
  const reportCustomer = () => {
    const { customer_name, bank_reference, staff_pdf_path, version, ...publicReport } = report;
    return { ...publicReport, proof_path:loanBase + "/reports/report/proof" };
  };
  await page.route("**/*", async route => {
    const request = route.request(), url = new URL(request.url()), address = url.pathname;
    if (url.origin !== origin) return route.abort();
    if (address === "/app.js") return route.fulfill({contentType:"text/javascript",body:js});
    if (address === "/style.css") return route.fulfill({contentType:"text/css",body:css});
    if (["/portal","/staff","/access","/queue","/messages"].includes(address)) return route.fulfill({contentType:"text/html",
      body:'<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/style.css"></head><body><div id="app"></div><script src="/app.js"></script></body></html>'});
    if (address === "/api/v1/servicing/loans/first") return route.fulfill({ json: {
      id:"first", business_name:"Juniper Studio LLC", borrower_name:"Taylor Reed", status:"current",
      original_principal_cents:12000000, outstanding_principal_cents:12000000, next_due_cents:100000,
      next_due_on:"2027-01-05", past_due_cents:0, days_past_due:0, maturity_date:"2027-12-05", rate_pct:10,
    } });
    if (!address.startsWith("/api/v1/loan-portal/") && address !== "/api/v1/admin/client-access/loans/first") return route.abort();
    expect(request.headers().authorization).toBe("Bearer fixture");
    const resource = address.slice(7);
    const json = (data: unknown) => route.fulfill({ json:data });
    if (resource === "/admin/client-access/loans/first") {
      expect(request.method()).toBe("GET");
      return json({facility_id:"first",loan_status:"active",loan_portal_enabled:true,customers:[],guidance:null});
    }
    if (resource === staffBase + "/instructions") {
      if (request.method() === "PUT") {
        posts.push({url:resource,body:request.postData()!});
        const { version, verified, wire, ach, reporting_enabled } = request.postDataJSON();
        expect(version).toBe(settings.version);
        expect(verified).toBe(true);
        settings = {...settings, wire, ach, reporting_enabled, version:version+1};
      } else expect(request.method()).toBe("GET");
      return json(settings);
    }
    if (resource === customerDocuments) {
      expect(request.method()).toBe("GET");
      return json({items:[terms]});
    }
    if (resource === customerDocuments + "/terms") {
      if (request.method() === "GET") return route.fulfill({contentType:"application/pdf",body:pdf.buffer});
      expect(request.method()).toBe("PUT");
      posts.push({url:resource,body:request.postData()!});
      expect(request.postDataJSON().version).toBe(terms.version);
      terms.shared = request.postDataJSON().shared;
      return json({items:[terms]});
    }
    if (resource === "/loan-portal/messages") return json({items:[{...loan,unread_count:seen?0:1},{...other,unread_count:0}]});
    if (resource === loanBase + "/messages/seen") {
      expect(request.postDataJSON()).toEqual({message_ids:["reply"]});
      seen = true;
      messages[0].seen = true;
      return json({ok:true});
    }
    if (resource === loanBase + "/messages") {
      if (request.method() === "POST") {
        posts.push({url:resource,body:request.postData()!});
        messages.push({id:"sent",body:request.postDataJSON().body,mine:true,seen:false,sent_at:"2027-01-05T12:05:00Z"});
      }
      return json({items:messages});
    }
    if (resource === "/loan-portal/loans/second/messages") return json({items:[]});
    if (resource === "/loan-portal/loans") return json({items:[loan,other]});
    if (resource === "/loan-portal/staff") return json({items:[{...loan,pending_count:1,oldest_submitted_at:"2027-01-05"}]});
    if (resource === staffBase) return json({reports:[report],policy,as_of:"2027-01-05",can_review:true});
    if (resource.endsWith("/proof")) return route.fulfill({ contentType:"image/png",body:image.buffer });
    if (resource.endsWith("/statement") || resource.endsWith("/agreement") || resource.endsWith("/receipts/report"))
      return route.fulfill({contentType:"application/pdf",body:pdf.buffer});
    if (resource === loanBase + "/instructions" || resource === "/loan-portal/loans/second/instructions") {
      expect(request.method()).toBe("GET");
      const tag = resource.startsWith(loanBase) ? "FIRST" : "SECOND";
      return json({
        version:1, reporting_enabled:!options.paused,
        wire:options.unpublished ? null : "Demo Bank\nWire routing: SAMPLE-WIRE-" + tag,
        ach:options.unpublished ? null : "Demo Bank\nACH routing: SAMPLE-ACH-" + tag,
        updated_at:"2027-01-05T12:30:00Z",
      });
    }
    if (resource === loanBase || resource === "/loan-portal/loans/second") {
      const confirmed = report.status === "confirmed";
      const first = resource === loanBase;
      return json({
        ...(first ? loan : other), as_of:"2027-01-05",closed_on:"2026-12-05",maturity_date:"2027-05-05",
        outstanding_principal_cents:first ? 5000000 : 350000, remaining_scheduled_cents:first ? confirmed ? 5275000 : 5375000 : 375000,
        next_due_on:confirmed ? "2027-02-05" : "2027-01-05", next_due_cents:confirmed ? 50000 : 75000,
        past_due_cents:0,interest_only:first,can_report:!options.paused,
        reporting_enabled:!options.paused, instruction_version:1,
        wire_available:!options.unpublished && !options.paused, ach_available:!options.unpublished && !options.paused,
        installments:[1,2,3,4,5].map(sequence => {
          const paid = confirmed ? (sequence === 1 ? 75000 : sequence === 2 ? 25000 : 0) : 0;
          const scheduled = first && sequence === 5 ? 5075000 : 75000;
          return {id:"i" + sequence,sequence,due_date:"2027-0" + sequence + "-05",amount_cents:scheduled,paid_cents:paid,remaining_cents:scheduled-paid,status:paid===scheduled?"paid":paid?"partial":sequence===1?"due_today":"upcoming"};
        }),
        support:{email:"help@example.test",phone:"800-555-0100"},preferences:{email:true,sms:false},
        reports:submitted && first ? [reportCustomer()] : [],
        history:confirmed ? [{id:"report",method:"wire",status:"received",amount_cents:100000,credited_cents:100000,receipt_path:loanBase + "/receipts/report",date:"2027-01-05",allocations:[{sequence:1,component:"interest",amount_cents:75000},{sequence:2,component:"interest",amount_cents:25000}]}] : [],
        documents:[{title:"Signed agreement",download_path:loanBase + "/documents/agreement"}],
      });
    }
    if (resource.endsWith("/preview")) {
      const data = request.postDataJSON();
      const io = resource === loanBase + "/preview";
      return json({applied_cents:data.amount_cents,extra_cents:data.extra_to_principal ? data.amount_cents-75000 : 0,
        next_due_on:"2027-02-05",next_due_cents:data.extra_to_principal ? 75000 : 150000 - data.amount_cents,
        outstanding_principal_cents:io ? 5000000 : 350000-70000-(data.extra_to_principal?25000:0),
        maturity_date:"2027-05-05",projected_payoff_on:"2027-05-05",final_payment_cents:io ? 5075000 : data.extra_to_principal ? 50000 : 75000,note:null});
    }
    const body = request.postDataBuffer()?.toString() || "";
    posts.push({url:resource,body});
    if (resource.endsWith("/preferences")) return json(request.postDataJSON());
    if (resource.endsWith("/policy")) {
      policy = {...request.postDataJSON(),version:2,ready:true};
      return json(policy);
    }
    expect(request.headers()["content-type"]).toContain("multipart/form-data; boundary=");
    if (resource.endsWith("/reports")) {
      if (body.includes('filename="damaged.pdf"')) return route.fulfill({status:422,json:{detail:"The PDF could not be read."}});
      if (body.includes('filename="confirmation.pdf"')) report.proof_name = pdf.name;
      report.transfer_method = body.includes('name="transfer_method"\r\n\r\nach') ? "ach" : "wire";
      submitted = true;
      if (options.retry && !interrupted) { interrupted = true; return route.abort(); }
      return json(reportCustomer());
    }
    if (resource.endsWith("/review")) {
      report = {...report,status:"confirmed",ach_status:null,received_cents:100000,received_on:"2027-01-05",bank_reference:"bank-id",version:"v2"};
      return json(report);
    }
    if (resource.endsWith("/attachment")) {
      report = {...report,staff_pdf_path:resource,version:"v3"};
      return json(report);
    }
    throw Error("Unexpected request " + resource);
  });
  return posts;
}

async function visual(page: Page, info: TestInfo, name: string) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  if (process.env.QC_PORTAL_SCREENSHOTS) await page.screenshot({fullPage:true,path:info.outputPath(name + ".png")});
}

test("customer proof is required and retry cannot create a different report", async ({page}, info) => {
  const posts = await fixture(page, {retry:true});
  await page.goto(origin + "/portal");
  await expect(page.getByRole("button",{name:/ACH payment/})).toBeDisabled();
  await expect(page.getByText("$53,750.00")).toBeVisible();
  await expect(page.getByRole("row").last()).toContainText("$50,750.00");
  await expect(page.getByRole("link",{name:"Message the servicing team"})).toHaveAttribute("href","/messages?loan=first");
  await visual(page, info, "overview");
  await page.getByRole("button",{name:"Pay now"}).click();
  await page.getByLabel("Amount sent").fill("1000.00");
  await page.getByLabel("Bank wire reference").fill("Bank-123");
  const proof = page.getByLabel("Proof of transfer");
  const submit = page.getByRole("button",{name:"Submit payment report"});
  await expect(submit).toBeDisabled();
  await proof.setInputFiles({...pdf,buffer:Buffer.from("invalid")});
  await expect(page.getByRole("alert")).toContainText("valid PDF");
  await expect(submit).toBeDisabled();
  await proof.setInputFiles(pdf);
  await expect(submit).toBeEnabled();
  await page.getByRole("button",{name:"Remove"}).click();
  await expect(submit).toBeDisabled();
  await proof.setInputFiles(pdf);
  await page.getByRole("button",{name:"Replace"}).waitFor();
  await proof.setInputFiles(await sampleImage(page));
  await expect(page.getByRole("img",{name:"Transfer confirmation"})).toBeVisible();
  await expect(page.getByText("Applied to loan")).toBeVisible();
  await visual(page, info, "wire-report");
  await submit.click();
  await expect(page.getByLabel("Amount sent")).toBeDisabled();
  await page.getByRole("button",{name:"Retry same report"}).click();
  await expect(page.getByRole("heading",{name:"Wire report submitted"})).toBeVisible();
  await expect(page.getByText("Pending review")).toBeVisible();
  await expect(page.getByText("$750.00")).toBeVisible();
  await page.getByRole("button",{name:"View transfer proof"}).click();
  await expect(page.getByRole("img",{name:"Transfer confirmation"})).toBeVisible();
  expect(posts).toHaveLength(2);
  const key = (body:string) => body.match(/name="idempotency_key"\r\n\r\n([^\r]+)/)?.[1];
  expect(key(posts[0].body)).toBeTruthy();
  expect(key(posts[1].body)).toEqual(key(posts[0].body));
  expect(posts[0].body).toContain('name="proof"; filename="wire.png"');
  expect(posts[0].body).toContain('name="extra_to_principal"\r\n\r\nfalse');
  expect(posts[0].body).toContain('name="transfer_method"\r\n\r\nwire');
  await visual(page, info, "pending");
});

test("customer-initiated bank ACH requires proof and does not enable in-app debit", async ({page}) => {
  const posts = await fixture(page);
  await page.goto(origin + "/portal");
  await expect(page.getByRole("button", {name:/In-app ACH payment/})).toBeDisabled();
  await page.getByRole("button", {name:"Transfer instructions"}).click();
  await expect(page.getByText(/SAMPLE-WIRE-FIRST/)).toBeVisible();
  await page.getByRole("tab", {name:"Bank ACH"}).or(page.getByRole("button", {name:"Bank ACH", exact:true})).click();
  await expect(page.getByText(/SAMPLE-ACH-FIRST/)).toBeVisible();
  await expect(page.getByText(/SAMPLE-WIRE-FIRST/)).not.toBeVisible();
  await page.getByRole("button", {name:"Report this transfer"}).click();
  await expect(page.getByLabel("Transfer method")).toHaveValue("ach");
  await page.getByLabel("Amount sent").fill("1000");
  await page.getByLabel("Bank ACH reference").fill("Bank-123");
  const submit = page.getByRole("button", {name:"Submit payment report"});
  await expect(submit).toBeDisabled();
  await page.getByLabel("Proof of transfer").setInputFiles(pdf);
  await submit.click();
  await expect(page.getByRole("heading", {name:"Bank ACH report submitted"})).toBeVisible();
  expect(posts.map(p => p.url)).toEqual([loanBase + "/reports"]);
  expect(posts[0].body).toContain('name="transfer_method"\r\n\r\nach');
  expect(posts[0].body).toContain('name="proof"; filename="confirmation.pdf"');
});

test("transfer details are confined to the selected loan", async ({page}) => {
  const posts = await fixture(page);
  await page.goto(origin + "/portal");
  const open = page.getByRole("button", {name:"Transfer instructions"});
  await open.click();
  await expect(page.getByText(/SAMPLE-WIRE-FIRST/)).toBeVisible();
  await page.getByLabel("Choose loan").selectOption("second");
  await expect(page.getByText(/SAMPLE-WIRE-FIRST/)).toHaveCount(0);
  await open.click();
  await expect(page.getByText(/SAMPLE-WIRE-SECOND/)).toBeVisible();
  await expect(page.getByText(/SAMPLE-WIRE-FIRST/)).toHaveCount(0);
  expect(posts).toEqual([]);
});

test("paused reporting keeps the schedule available and blocks new reports", async ({page}) => {
  const posts = await fixture(page, {paused:true});
  await page.goto(origin + "/portal");
  await expect(page.getByRole("table", {name:"Payment schedule"})).toBeVisible();
  await expect(page.getByRole("button", {name:"Pay now", disabled:false})).toHaveCount(0);
  await expect(page.getByRole("button", {name:"Submit payment report"})).toHaveCount(0);
  await page.getByRole("button", {name:"Payment history"}).click();
  await expect(page.getByRole("heading", {name:"Payment history"})).toBeVisible();
  expect(posts).toEqual([]);
});

test("unpublished instructions do not expose any bank details", async ({page}) => {
  const posts = await fixture(page, {unpublished:true});
  await page.goto(origin + "/portal");
  await page.getByRole("button", {name:"Transfer instructions"}).click();
  await expect(page.getByText(/No instructions are published/)).toBeVisible();
  await expect(page.getByRole("button", {name:"Copy instructions"})).toHaveCount(0);
  await expect(page.getByRole("button", {name:"Report this transfer"})).toHaveCount(0);
  await expect(page.getByRole("link", {name:"Message the servicing team"})).toBeVisible();
  expect(posts).toEqual([]);
});

test("switching loans clears drafts and principal election uses a server estimate", async ({page}) => {
  const posts = await fixture(page);
  await page.goto(origin + "/portal");
  await page.getByRole("button",{name:"Pay now"}).click();
  await page.getByLabel("Bank wire reference").fill("private-a");
  await page.getByLabel("Proof of transfer").setInputFiles(await sampleImage(page));
  await page.getByLabel("Choose loan").selectOption("second");
  await page.getByRole("button",{name:"Pay now"}).click();
  await expect(page.getByLabel("Bank wire reference")).toHaveValue("");
  await page.getByLabel("Amount sent").fill("1000");
  await page.getByRole("checkbox",{name:/Apply any extra/}).check();
  await expect(page.getByText("Extra to principal")).toBeVisible();
  await expect(page.getByText("Projected payoff")).toBeVisible();
  await expect(page.getByText("Contract maturity")).toBeVisible();
  await expect(page.getByText("$250.00")).toBeVisible();
  await expect(page.getByRole("button",{name:"Submit payment report"})).toBeDisabled();
  await page.getByRole("button",{name:"Cancel"}).click();
  await page.getByRole("button",{name:"Reminders"}).click();
  await page.getByRole("checkbox",{name:"Email reminders"}).uncheck();
  await page.getByRole("button",{name:"Save preferences"}).click();
  await expect(page.getByText("Preferences saved.")).toBeVisible();
  expect(posts.map(p=>p.url)).toEqual(["/loan-portal/loans/second/preferences"]);
  await page.getByRole("button",{name:"Documents"}).click();
  const downloaded = page.waitForEvent("download");
  await page.getByRole("button",{name:"Get statement"}).click();
  expect((await downloaded).suggestedFilename()).toBe("Statement-2026-12-05-2027-01-05.pdf");
});

test("a server-rejected proof preserves the wire fields and a valid PDF can replace it", async ({page}) => {
  const posts = await fixture(page);
  await page.goto(origin + "/portal");
  await page.getByRole("button",{name:"Pay now"}).click();
  await page.getByLabel("Amount sent").fill("1000.00");
  await page.getByLabel("Bank wire reference").fill("Bank-123");
  const proof = page.getByLabel("Proof of transfer");
  const submit = page.getByRole("button",{name:"Submit payment report"});
  await proof.setInputFiles({...pdf,name:"damaged.pdf",buffer:Buffer.from("%PDF-1.7\n%%EOF")});
  await submit.click();
  await expect(page.getByRole("alert")).toContainText("The PDF could not be read.");
  await expect(page.getByLabel("Amount sent")).toHaveValue("1000.00");
  await expect(page.getByLabel("Bank wire reference")).toHaveValue("Bank-123");
  await proof.setInputFiles(pdf);
  await expect(page.getByText(pdf.name)).toBeVisible();
  await submit.click();
  await expect(page.getByRole("heading",{name:"Wire report submitted"})).toBeVisible();
  expect(posts[1].body).toContain('name="proof"; filename="confirmation.pdf"');
});

test("wire and ACH setup stays visible beside payments and opens from customer access and transfer reports", async ({page}, info) => {
  const posts = await fixture(page, {unpublished:true});
  await page.goto(origin + "/access");
  const tabs = page.getByRole("tablist", {name:"Loan workspace"});
  const instructions = tabs.getByRole("tab", {name:"Wire & ACH instructions"});
  await expect(instructions).toBeInViewport({ratio:0.99});
  await expect(tabs.getByRole("tab", {name:"Payments"})).toHaveAttribute("aria-selected","true");
  await instructions.click();
  const setup = page.getByRole("button", {name:"Set up instructions"});
  await expect(setup).toBeVisible();
  await expect(page.getByText("Not published", {exact:true})).toHaveCount(2);
  await expect(page.getByText(/In-app ACH debits stay locked/)).toBeVisible();
  await expect(page.getByRole("heading",{name:"Customer documents"})).toHaveCount(0);
  await page.mouse.move(0,0);
  await page.screenshot({path:info.outputPath("instructions.png"),fullPage:true});
  await setup.click();
  await expect(page.getByLabel("Wire instructions",{exact:true})).toBeEmpty();
  await expect(page.getByLabel("Bank ACH instructions",{exact:true})).toBeEmpty();
  await page.screenshot({path:info.outputPath("editor.png"),fullPage:true});
  await page.getByRole("button",{name:"Cancel",exact:true}).click();
  for (const view of ["customer","wires"]) {
    await page.goto(origin + "/access?view=" + view);
    await page.getByRole("button",{name:"Wire & ACH instructions",exact:true}).click();
    await expect(instructions).toHaveAttribute("aria-selected","true");
    await expect(setup).toBeVisible();
  }
  expect(posts).toEqual([]);
});

test("loan navigation adapts to a compact workspace without clipping the active tab", async ({page}) => {
  await fixture(page);
  await page.goto(origin + "/access?view=instructions");
  const tabs = page.getByRole("tablist", {name:"Loan workspace"});
  const instructions = tabs.getByRole("tab", {name:"Wire & ACH instructions"});
  await expect(instructions).toHaveAttribute("aria-selected","true");
  for (const width of [268,301,338,540,560,760,940,1120]) {
    await page.setViewportSize({width:width+52,height:810});
    await page.locator("main.content").evaluate((el, w) => {
      el.style.paddingInline = "0";
      el.style.width = w + "px";
    }, width);
    await expect(tabs.getByRole("tab")).toHaveCount(width >= 1120 ? 6 : width >= 940 ? 5 : width >= 760 ? 4 : width >= 560 ? 3 : 2);
    await expect.poll(() => tabs.evaluate(el => el.scrollWidth - el.clientWidth),{message:"Workspace width " + width}).toBeLessThanOrEqual(1);
    await expect(instructions).toBeInViewport({ratio:0.99});
  }
});

test("staff must preview each loan's instructions and verify the changes before publication", async ({page}, info) => {
  const posts = await fixture(page);
  await page.goto(origin + "/access?view=instructions");
  const review = page.getByRole("button", {name:"Review changes"});
  const publish = page.getByRole("button", {name:"Publish changes"});
  const verify = page.getByRole("checkbox", {name:/I verified the recipient/});
  const wire = "Demo Bank\nRouting: SAMPLE-WIRE-ONLY\nMemo: LOAN-1A2B3C4D5E6F7890";
  const ach = "Demo Bank\nRouting: SAMPLE-ACH-ONLY";
  await expect(page.getByText("LOAN-1A2B3C4D5E6F7890")).toBeVisible();
  await page.getByRole("button", {name:"Edit instructions"}).click();
  await expect(review).toBeDisabled();
  await page.getByLabel("Wire instructions", {exact:true}).fill(wire);
  await page.getByLabel("Bank ACH instructions", {exact:true}).fill(ach);
  await review.click();
  await expect(page.getByText(/SAMPLE-WIRE-ONLY/)).toBeVisible();
  await expect(page.getByText(/SAMPLE-ACH-ONLY/)).toBeVisible();
  await expect(page.getByRole("heading",{name:"Review transfer instructions"})).toBeFocused();
  await page.screenshot({path:info.outputPath("review.png"),fullPage:true});
  await expect(publish).toBeDisabled();
  await verify.check();
  await page.getByRole("button", {name:"Back to edit"}).click();
  await review.click();
  await expect(publish).toBeDisabled();
  expect(posts).toEqual([]);
  await verify.check();
  await publish.click();
  await expect(page.getByText("Customer settings updated for this loan.")).toBeVisible();
  await page.getByRole("button", {name:"Edit instructions"}).click();
  await expect(page.getByLabel("Bank ACH instructions", {exact:true})).toHaveValue(ach);
  await page.getByLabel("Enable transfer reporting").uncheck();
  await review.click();
  await expect(page.getByText("Reporting paused")).toBeVisible();
  await verify.check();
  await publish.click();
  await expect(page.getByText("Customer settings updated for this loan.")).toBeVisible();
  expect(posts.map(p => p.url)).toEqual([staffBase + "/instructions",staffBase + "/instructions"]);
  expect(posts.map(p => JSON.parse(p.body))).toEqual([
    {version:1,wire,ach,reporting_enabled:true,verified:true},
    {version:2,wire,ach,reporting_enabled:false,verified:true},
  ]);
});

test("staff document sharing requires opening and approving the exact PDF and supports withdrawal", async ({page}) => {
  const posts = await fixture(page);
  await page.goto(origin + "/access?view=customer");
  const review = page.getByRole("checkbox", {name:/I reviewed every page/});
  const share = page.getByRole("button", {name:"Share with customers"});
  const resource = staffBase + "/customer-documents/terms";
  await expect(page.getByText("Accepted loan terms")).toBeVisible();
  await expect(share).toBeDisabled();
  await expect(review).toBeDisabled();
  const request = page.waitForRequest(r => r.url() === origin + "/api/v1" + resource && r.method() === "GET");
  await page.getByRole("button", {name:"Review PDF"}).click();
  await request;
  await expect(page.getByRole("link", {name:"Open PDF in new tab"})).toHaveAttribute("href",/^blob:/);
  await expect(share).toBeDisabled();
  await review.check();
  expect(posts).toEqual([]);
  await share.click();
  await expect(page.getByText("Shared with customers")).toBeVisible();
  await page.getByRole("button", {name:"Stop sharing"}).click();
  await expect(page.getByText("Private", {exact:true})).toBeVisible();
  await expect(review).toBeDisabled();
  await expect(share).toBeDisabled();
  expect(posts.map(p => p.url)).toEqual([resource,resource]);
  expect(posts.map(p => JSON.parse(p.body))).toEqual([
    {version:"a".repeat(64),shared:true},
    {version:"a".repeat(64),shared:false},
  ]);
});

test("review confirms without a staff file, adding one later leaves cash untouched", async ({page}, info) => {
  const posts = await fixture(page,{existing:true});
  await page.goto(origin + "/queue");
  await page.locator("summary").click();
  await expect(page.getByRole("link",{name:"Review reports"})).toHaveAttribute("href","/loans/servicing/first?view=wires");
  await page.goto(origin + "/staff");
  await page.getByLabel("Review decision").selectOption("duplicate");
  const duplicate = page.getByRole("button", {name:"Mark duplicate"});
  await expect(duplicate).toBeDisabled();
  await page.getByLabel(/Customer-facing note/).fill("    ");
  await expect(duplicate).toBeDisabled();
  await page.getByLabel(/Customer-facing note/).fill("Original transfer verified against bank history.");
  await expect(duplicate).toBeEnabled();
  await page.getByLabel("Review decision").selectOption("confirm");
  await page.getByRole("button",{name:"View transfer proof"}).click();
  await expect(page.getByRole("img",{name:"Transfer confirmation"})).toBeVisible();
  await page.getByLabel("Amount received").fill("1000");
  await page.getByLabel("Date received").fill("2027-01-05");
  await page.getByLabel("Bank transaction ID").fill("bank-id");
  const confirm = page.getByRole("button",{name:"Confirm and record payment"});
  await expect(confirm).toBeDisabled();
  await page.getByRole("checkbox",{name:/independently verified/}).check();
  await visual(page, info, "staff");
  await confirm.click();
  await expect(page.getByText("Report updated · Confirmed")).toBeVisible();
  await page.getByLabel("Staff PDF").setInputFiles(pdf);
  await page.getByRole("button",{name:"Attach staff PDF"}).click();
  await expect(page.getByRole("button",{name:"View staff PDF"})).toBeVisible();
  expect(posts.map(p => p.url)).toEqual([staffBase + "/reports/report/review",staffBase + "/reports/report/attachment"]);
  expect(posts[0].body).not.toContain("staff_pdf");
  await page.goto(origin + "/portal");
  await expect(page.getByText("$500.00").first()).toBeVisible();
  await page.getByRole("button",{name:"Payment history"}).click();
  await expect(page.getByText("Payment 2 · Interest")).toBeVisible();
  await expect(page.getByRole("button",{name:"Get receipt"})).toBeVisible();
  await expect(page.getByRole("button",{name:"View staff PDF"})).toHaveCount(0);
});

test("processing ACH prevents approval and settings save the per-loan method", async ({page}) => {
  const posts = await fixture(page,{existing:true,processing:true});
  await page.goto(origin + "/staff");
  await expect(page.getByText(/Confirmation is blocked/)).toBeVisible();
  await page.getByLabel("Amount received").fill("1000");
  await page.getByLabel("Date received").fill("2027-01-05");
  await page.getByLabel("Bank transaction ID").fill("bank-id");
  await page.getByRole("checkbox",{name:/independently verified/}).check();
  await expect(page.getByRole("button",{name:"Confirm and record payment"})).toBeDisabled();
  await page.getByText(/Payment allocation settings/).click();
  await page.getByLabel("Extra principal on amortizing payments").selectOption("recast");
  await page.getByLabel("Partial payment order").selectOption("fees,interest,principal");
  await page.getByRole("button",{name:"Save allocation settings"}).click();
  await expect(page.getByText("Allocation settings saved · Version 2")).toBeVisible();
  expect(JSON.parse(posts[0].body)).toMatchObject({version:1,extra_principal_method:"recast",allocation_order:["fees","interest","principal"]});
});

test("loan support retains the selected loan, routes replies, and keeps applications separate", async ({page}, info) => {
  const posts = await fixture(page);
  await page.goto(origin + "/portal");
  await expect(page.getByRole("link", {name:"800-555-0100"})).toHaveAttribute("href", "tel:8005550100");
  await expect(page.getByRole("link", {name:"help@example.test"})).toHaveAttribute("href", "mailto:help@example.test");
  await page.getByRole("link", {name:"Message the servicing team"}).click();
  await expect(page.getByRole("log")).toContainText("How can I help with your wire?");
  await expect(page.getByLabel("Loan support", {exact:true})).toHaveValue("first");
  await page.getByLabel("Message the loan team").fill("  Please check my last wire.  ");
  await page.getByRole("button", {name:"Send message"}).click();
  await expect(page.getByRole("log")).toContainText("Please check my last wire.");
  await visual(page, info, "support");
  expect(posts).toEqual([{url:loanBase + "/messages",body:JSON.stringify({body:"Please check my last wire."})}]);
  await page.getByLabel("Loan support", {exact:true}).selectOption("second");
  await expect(page.getByRole("log")).toContainText("Send your question");
  await expect(page.getByRole("log")).not.toContainText("Please check my last wire.");
  await page.getByRole("button",{name:"Applications"}).click();
  await expect(page.getByText("Application inbox")).toBeVisible();
});
