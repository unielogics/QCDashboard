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
      "import '@/app/globals.css'; import '@/app/app-extras.css';",
      "const qc=new QueryClient();",
      "createRoot(document.getElementById('app')).render(<QueryClientProvider client={qc}><main className='content'>",
      " {location.pathname==='/messages'?<CustomerLoanMessages funding userId='customer'>Application inbox</CustomerLoanMessages>:location.pathname==='/staff'?<StaffLoanPortal id='first' userId='manager'/>:location.pathname==='/queue'?<PortfolioWires userId='manager'/>:<Portal/>}",
      "</main></QueryClientProvider>);",
    ].join("\n") }, write: false, outdir: "bundle", bundle: true, format: "iife", platform: "browser", jsx: "automatic",
    alias: { "@": path.join(root, "src") }, external: ["/images/*", "/fonts/*", "/icons/*", "node:*", "@napi-rs/canvas"],
    define: { "process.env.NODE_ENV": '"production"', "process.env.NEXT_PUBLIC_API_URL": JSON.stringify(origin) },
    plugins: [{ name: "portal-signed-fixture", setup(build: {onResolve: Function; onLoad: Function}) {
      build.onResolve({filter:/^(@\/hooks\/useApi|next\/link)$/}, (a: {path:string}) => ({ path:a.path, namespace:"session" }));
      build.onLoad({filter:/.*/,namespace:"session"}, (a: {path:string}) => ({resolveDir:root, loader:"tsx", contents:a.path==="next/link"
        ? "export default function Link({href,children}) {return <a href={href}>{children}</a>}"
        : "import {api} from '@/lib/api';const request=(p,o)=>api(p,{...o,retryDelaysMs:[],authToken:'fixture'});export const useAuthedApi=()=>request;export const useCurrentUser=()=>({data:{id:'customer'}});"}));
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

async function fixture(page: Page, options: { existing?: boolean; processing?: boolean; retry?: boolean;
  support?: { email: string | null; phone: string | null } } = {}) {
  const posts: { url:string; body:string }[] = [];
  const image = await sampleImage(page);
  let seen = false;
  const messages = [{id:"reply",body:"How can I help with your wire?",mine:false,seen:false,sent_at:"2027-01-05T12:00:00Z"}];
  let policy: LoanPolicy | null = { ready:true, version:1, allocation_order:["interest","principal","fees"],
    overdue_first:true, extra_principal_method:"keep_payment", agreement_reference:"Loan agreement § 3" };
  let report: StaffReport = {
    id:"report", amount_cents:100000, sent_on:"2027-01-05", reference:"Bank-123",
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
    if (["/portal","/staff","/queue","/messages"].includes(address)) return route.fulfill({contentType:"text/html",
      body:'<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/style.css"></head><body><div id="app"></div><script src="/app.js"></script></body></html>'});
    if (!address.startsWith("/api/v1/loan-portal/")) return route.abort();
    expect(request.headers().authorization).toBe("Bearer fixture");
    const resource = address.slice(7);
    const json = (data: unknown) => route.fulfill({ json:data });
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
    if (resource === loanBase || resource === "/loan-portal/loans/second") {
      const confirmed = report.status === "confirmed";
      const first = resource === loanBase;
      return json({
        ...(first ? loan : other), as_of:"2027-01-05",closed_on:"2026-12-05",maturity_date:"2027-05-05",
        outstanding_principal_cents:first ? 5000000 : 350000, remaining_scheduled_cents:first ? confirmed ? 5275000 : 5375000 : 375000,
        next_due_on:confirmed ? "2027-02-05" : "2027-01-05", next_due_cents:confirmed ? 50000 : 75000,
        past_due_cents:0,interest_only:first,can_report:true,
        installments:[1,2,3,4,5].map(sequence => {
          const paid = confirmed ? (sequence === 1 ? 75000 : sequence === 2 ? 25000 : 0) : 0;
          const scheduled = first && sequence === 5 ? 5075000 : 75000;
          return {id:"i" + sequence,sequence,due_date:"2027-0" + sequence + "-05",amount_cents:scheduled,paid_cents:paid,remaining_cents:scheduled-paid,status:paid===scheduled?"paid":paid?"partial":sequence===1?"due_today":"upcoming"};
        }),
        support:options.support ?? {email:"help@example.test",phone:"800-555-0100"},preferences:{email:true,sms:false},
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
  await visual(page, info, "pending");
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

for (const [variant, phone] of [
  ["formatted", "+1 (862) 384-1951"],
  ["encoded dial link", "tel:%2B18623841951;ext=45"],
  ["messaging link", "https://api.whatsapp.com/send?phone=18623841951&text=ref1"],
]) test("loan support omits retired contact and keeps secure support available · " + variant, async ({ page }) => {
  const posts = await fixture(page, { support: { email: null, phone } });
  await page.goto(origin + "/portal");
  await expect(page.getByRole("link", {name:"support@qualifiedcommercial.com"}))
    .toHaveAttribute("href", "mailto:support@qualifiedcommercial.com");
  await expect(page.locator('a[href^="tel:"],a[href^="sms:"]')).toHaveCount(0);
  await expect(page.locator("#loan-support")).not.toContainText("1951");
  await page.getByRole("link", {name:"Message the servicing team"}).click();
  await expect(page.getByLabel("Loan support", {exact:true})).toHaveValue("first");
  expect(posts).toEqual([]);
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
