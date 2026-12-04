import { expect, test, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import path from "node:path";
import { readFile } from "node:fs/promises";

const origin = "https://document-domains.test";
let script: string, css: string;
test.beforeAll(async () => {
  const root = process.cwd(), resolve = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(resolve.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const source = await readFile(path.join(root, "src/hooks/useApi.ts"), "utf8");
  const names = [...source.matchAll(/export (?:async )?(?:function|const|class) (\w+)/g)].map(match => match[1]);
  const implementations: Record<string, string> = {
    useAuthedApi: "export const useAuthedApi=()=>call;",
    useCurrentUser: "export const useCurrentUser=()=>({authReady:true,authScope:'staff:session-a',data:{id:'staff-a',role:new URLSearchParams(location.search).get('role')||'super_admin'}});",
    useDocuments: "export const useDocuments=(id)=>useQuery({queryKey:['documents',id],queryFn:()=>call('/documents?loan_id='+id)});",
    useLenders: "export const useLenders=()=>useQuery({queryKey:['lenders'],queryFn:()=>call('/lenders')});",
    useLenderAttachmentFromDoc: "export const useLenderAttachmentFromDoc=()=>useMutation({mutationFn:body=>call('/loans/'+body.loanId+'/from-doc',{method:'POST',body:JSON.stringify(body)})});",
    useCreateLenderPackage: "export const useCreateLenderPackage=()=>useMutation({mutationFn:body=>call('/lender-package',{method:'POST',body:JSON.stringify(body)})});",
  };
  const mocks: Record<string, string> = {
    "@/hooks/useApi": `import{useQuery,useMutation}from'@tanstack/react-query';const call=(...args)=>window.fixtureApi(...args);${names.map(name => implementations[name] || `export const ${name}=()=>({});`).join("\n")}`,
    "next/link": "export default function Link({children,...props}){return <a {...props}>{children}</a>}",
    "@/components/buckets/BucketFileReviewPanel": "import{useEffect,useState}from'react';export function BucketFileReviewPanel({loadReview}){const[data,setData]=useState(null);useEffect(()=>{let active=true;loadReview().then(value=>{if(active)setData(value)});return()=>{active=false}},[loadReview]);return <p data-testid='authorized-preview'>{data?'Preview ready: '+data.file.file_name:'Loading authorized preview'}</p>}",
  };
  const result = await esbuild.build({ stdin: { resolveDir: root, loader: "tsx", contents: `import React,{useState}from'react';import{createRoot}from'react-dom/client';import{QueryClient,QueryClientProvider}from'@tanstack/react-query';import{ExecutedContractPicker}from'@/components/servicing/ExecutedContractPicker';import{LoanInvestorDocuments}from'@/components/loans/LoanInvestorDocuments';import{LenderThreadAttachmentBar}from'@/app/loans/[id]/components/LenderThreadAttachmentBar';import{LenderSendModal}from'@/app/loans/[id]/components/LenderSendModal';import'@/app/globals.css';import'@/app/app-extras.css';window.fixtureApi=async(path,options={})=>{const response=await fetch('${origin}/api/v1'+path,options);const body=await response.json();if(!response.ok)throw Object.assign(new Error(body.detail||'Fixture failed'),{status:response.status});return body};function App(){const[attachments,setAttachments]=useState([]),[done,setDone]=useState(false);const mode=location.pathname;return <main style={{padding:16}}>{mode==='/contract'?<><ExecutedContractPicker loanId='loan-a' onFiled={()=>setDone(true)}/>{done&&<p>Contract filed</p>}</>:mode==='/investor'?<LoanInvestorDocuments loanId='loan-a'/>:mode==='/lender'?<LenderSendModal open onClose={()=>{}} loan={{id:'loan-a',deal_id:'QC-1',address:'Test address'}}/>:<LenderThreadAttachmentBar loanId='loan-a' attachments={attachments} onChange={setAttachments}/>}</main>}createRoot(document.getElementById('app')).render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><App/></QueryClientProvider>);` }, write: false, outdir: "fixture", bundle: true, platform: "browser", format: "iife", jsx: "automatic", alias: { "@": path.join(root, "src") }, define: { "process.env.NODE_ENV": '"production"', "process.env.NEXT_PUBLIC_API_URL": JSON.stringify(origin) }, loader: { ".module.css": "local-css" }, plugins: [{ name: "domain-fixture", setup(build: { onResolve: Function; onLoad: Function }) { build.onResolve({ filter: /.*/ }, (args: { path: string }) => args.path in mocks ? { path: args.path, namespace: "mock" } : undefined); build.onLoad({ filter: /.*/, namespace: "mock" }, (args: { path: string }) => ({ contents: mocks[args.path], loader: "tsx", resolveDir: root })); } }], logLevel: "silent" });
  script = result.outputFiles.find((file: { path: string }) => file.path.endsWith(".js"))!.text;
  css = result.outputFiles.find((file: { path: string }) => file.path.endsWith(".css"))!.text;
});

async function setup(page: Page) {
  const calls: Array<{ path: string; method: string; body: Record<string, unknown> }> = [];
  let releaseAttachment = () => {};
  const attachmentGate = new Promise<void>(resolve => { releaseAttachment = resolve; });
  const files = Array.from({ length: 52 }, (_, index) => ({ id: `file-${String(index).padStart(3, "0")}`, file_name: `report-${String(index).padStart(3, "0")}.pdf`, created_at: new Date(Date.UTC(2026, 10, 1, index)).toISOString(), preview_path: `/preview/file-${String(index).padStart(3, "0")}`, content_type: "application/pdf", size_bytes: 100, linked: false }));
  const documents = [
    { id: "doc-a", name: "Financial statement", file_name: "actual-bank.pdf", uploaded_at: "2026-11-02T10:00:00Z", status: "received", s3_key: "stored-a", preview_path: "/documents/doc-a/preview", content_type: "application/pdf" },
    { id: "doc-b", name: "Closing statement", file_name: "actual-closing.pdf", uploaded_at: "2026-11-01T10:00:00Z", status: "verified", s3_key: "stored-b", preview_path: "/documents/doc-b/preview", content_type: "application/pdf" },
    { id: "doc-c", name: "Pending upload", status: "requested", s3_key: null },
    { id: "doc-d", name: "Uploaded request", file_name: "uploaded-request.pdf", uploaded_at: null, status: "requested", s3_key: "stored-d", preview_path: "/documents/doc-d/preview", content_type: "application/pdf" },
  ];
  await page.route(`${origin}/**`, async route => {
    const request = route.request(), url = new URL(request.url());
    if (!url.pathname.startsWith("/api/v1")) return route.fulfill({ contentType: "text/html", body: `<html><head><style>${css}</style></head><body><div id="app"></div><script>${script}</script></body></html>` });
    const p = url.pathname.slice(7), method = request.method(), body = request.postDataJSON?.() || {};
    calls.push({ path: p + url.search, method, body });
    const json = (data: unknown) => route.fulfill({ contentType: "application/json", body: JSON.stringify(data) });
    if (p.endsWith("/contract-files") || p.endsWith("/document-candidates")) {
      const query = url.searchParams.get("search") || url.searchParams.get("q") || "", order = url.searchParams.get("sort");
      const rows = files.filter(file => file.file_name.includes(query)).sort((a, b) => order === "oldest" ? a.created_at.localeCompare(b.created_at) : b.created_at.localeCompare(a.created_at));
      const offset = Number(url.searchParams.get("offset") || 0), limit = Number(url.searchParams.get("limit") || 50);
      return json({ as_of: "2026-12-03", has_more: offset + limit < rows.length, items: rows.slice(offset, offset + limit) });
    }
    if (p === "/capital/admin/loans/loan-a/documents") return json({ items: [], bucket: { id: "bucket-a", name: "Loan documents" } });
    if (p === "/servicing/loans/loan-a/filed-contracts" || p.startsWith("/capital/admin/loans/loan-a/documents/")) return json({});
    if (p.startsWith("/preview/") || p.endsWith("/preview")) return json({ url: "https://storage.test/authorized.pdf", expires_in: 60 });
    if (p === "/documents") return json(documents);
    if (p === "/lenders") return json([{ id: "lender-a", name: "Approved lender", submission_email: "lender@example.test" }]);
    if (p.endsWith("/from-doc")) {
      if (body.documentId === "doc-b") await attachmentGate;
      return json({ attachment_id: body.documentId === "doc-b" ? "attachment-b" : "attachment-a", filename: body.documentId === "doc-b" ? "actual-closing.pdf" : "actual-bank.pdf", source: "system_doc_ref", size_bytes: 100 });
    }
    if (p === "/lender-package") return json({ recipients: [{ id: "lender-a" }] });
    throw new Error(`Unhandled ${method} ${p}`);
  });
  return Object.assign(calls, { releaseAttachment });
}

test("contract picker sorts globally, searches beyond its first page, previews before committing and retains the exact source", async ({ page }) => {
  const calls = await setup(page); await page.goto(origin + "/contract");
  await page.getByRole("button", { name: "File an executed PDF", exact: true }).click();
  await page.getByRole("button", { name: "Executed PDF", exact: true }).click();
  const picker = page.getByRole("dialog", { name: "Executed PDF file picker" });
  await picker.getByRole("button", { name: "Oldest", exact: true }).click();
  await expect(picker.getByRole("option").nth(1)).toContainText("report-000.pdf");
  await picker.getByRole("textbox", { name: "Search Executed PDF by filename" }).fill("report-051");
  await picker.getByRole("option", { name: /report-051\.pdf/ }).click();
  expect(calls.filter(call => call.method === "POST")).toEqual([]);
  await expect(picker.locator('[data-testid="authorized-preview"]')).toContainText("report-051.pdf");
  await picker.getByRole("button", { name: "Use file", exact: true }).click();
  await expect(page.getByRole("button", { name: "Executed PDF", exact: true })).toContainText("report-051.pdf");
  await page.getByRole("textbox", { name: "Execution date" }).fill("2026-11-02");
  await page.getByRole("button", { name: "File executed contract", exact: true }).click();
  await expect(page.getByText("Contract filed", { exact: true })).toBeVisible();
  expect(calls.find(call => call.method === "POST")?.body.bucket_file_id).toBe("file-051");
  expect(calls.some(call => call.path.includes("sort=oldest"))).toBe(true);
});

test("investor file linking keeps its selected ID across search/order and writes only the confirmed file", async ({ page }) => {
  const calls = await setup(page); await page.goto(origin + "/investor");
  await page.getByRole("button", { name: "Bucket file", exact: true }).click();
  let picker = page.getByRole("dialog", { name: "Bucket file file picker" });
  await picker.getByRole("option", { name: /report-051\.pdf/ }).click();
  await picker.getByRole("button", { name: "Use file", exact: true }).click();
  await page.getByRole("button", { name: "Bucket file", exact: true }).click();
  picker = page.getByRole("dialog", { name: "Bucket file file picker" });
  await picker.getByRole("textbox", { name: "Search Bucket file by filename" }).fill("no-match");
  await picker.getByRole("button", { name: "Oldest", exact: true }).click();
  await picker.getByRole("button", { name: "Use file", exact: true }).click();
  await expect(page.getByRole("button", { name: "Bucket file", exact: true })).toContainText("report-051.pdf");
  expect(calls.filter(call => call.method === "PUT")).toEqual([]);
  await page.getByRole("button", { name: "Link selected file", exact: true }).click();
  await expect(page.getByText("File shared with all investors assigned to this loan.", { exact: true })).toBeVisible();
  expect(calls.find(call => call.method === "PUT")?.path).toBe("/capital/admin/loans/loan-a/documents/file-051");
});

test("investor document picker remains restricted to SuperAdmin", async ({ page }) => {
  const calls = await setup(page); await page.goto(origin + "/investor?role=loan_executive");
  await expect(page.getByRole("button", { name: "Bucket file", exact: true })).toHaveCount(0);
  expect(calls).toHaveLength(0);
});

test("lender attachment picker searches actual filenames, preserves uploaded eligibility and attaches the original ID", async ({ page }) => {
  const calls = await setup(page); await page.goto(origin + "/thread");
  await page.getByRole("button", { name: "Pick from loan files", exact: true }).click();
  const picker = page.getByRole("dialog", { name: "Pick from loan files file picker" });
  await expect(picker.getByRole("option", { name: /Pending upload/ })).toHaveCount(0);
  await expect(picker.getByRole("option", { name: /uploaded-request\.pdf/ })).toHaveCount(1);
  await picker.getByRole("textbox", { name: "Search Pick from loan files by filename" }).fill("actual-bank");
  await picker.getByRole("option", { name: /actual-bank\.pdf/ }).click();
  await expect(picker.locator('[data-testid="authorized-preview"]')).toContainText("actual-bank.pdf");
  expect(calls.some(call => call.path.endsWith("/from-doc"))).toBe(false);
  await picker.getByRole("button", { name: "Use file", exact: true }).click();
  await expect(page.getByText("actual-bank.pdf", { exact: true })).toBeVisible();
  expect(calls.find(call => call.path.endsWith("/from-doc"))?.body).toEqual({ loanId: "loan-a", documentId: "doc-a" });
});

test("lender package picker keeps received/verified eligibility and selected document IDs", async ({ page }) => {
  const calls = await setup(page); await page.goto(origin + "/lender");
  await page.getByRole("button", { name: "Approved lender", exact: false }).click();
  await page.getByRole("button", { name: "Add a loan document to the lender package", exact: true }).click();
  const picker = page.getByRole("dialog", { name: "Add a loan document to the lender package file picker" });
  await expect(picker.getByRole("option", { name: /uploaded-request\.pdf/ })).toHaveCount(0);
  await expect(picker.getByRole("option", { name: /Pending upload/ })).toHaveCount(0);
  await picker.getByRole("button", { name: "Oldest", exact: true }).click();
  await expect(picker.getByRole("option").first()).toContainText("actual-closing.pdf");
  await picker.getByRole("option", { name: /actual-closing\.pdf/ }).click();
  await picker.getByRole("button", { name: "Use file", exact: true }).click();
  await page.getByRole("button", { name: "Create package", exact: true }).click();
  await expect(page.getByText(/Secure package created for 1 lender/)).toBeVisible();
  expect(calls.find(call => call.path === "/lender-package")?.body.payload).toMatchObject({ document_ids: ["doc-b"], lender_ids: ["lender-a"] });
});

test("late attachment completion preserves chip removals made after closing the picker", async ({ page }) => {
  const calls = await setup(page); await page.goto(origin + "/thread");
  const pick = async (filename: string) => {
    await page.getByRole("button", { name: "Pick from loan files", exact: true }).click();
    const picker = page.getByRole("dialog", { name: "Pick from loan files file picker" });
    await picker.getByRole("option", { name: new RegExp(filename.replaceAll(".", "\\.")) }).click();
    await picker.getByRole("button", { name: "Use file", exact: true }).click();
  };
  await pick("actual-bank.pdf");
  await expect(page.getByRole("button", { name: "Remove actual-bank.pdf", exact: true })).toBeVisible();
  await pick("actual-closing.pdf");
  await expect.poll(() => calls.filter(call => call.path.endsWith("/from-doc")).length).toBe(2);
  await page.getByRole("button", { name: "Remove actual-bank.pdf", exact: true }).click();
  calls.releaseAttachment();
  await expect(page.getByRole("button", { name: "Remove actual-closing.pdf", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Remove actual-bank.pdf", exact: true })).toHaveCount(0);
});
