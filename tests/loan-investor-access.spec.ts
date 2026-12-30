import { expect, test, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import path from "node:path";

const origin = "https://loan-investors.test";
const base = "/capital/admin/loans/facility-1";
let script: string, css: string;

test.beforeAll(async () => {
  const root = process.cwd(), resolve = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(resolve.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const result = await esbuild.build({
    stdin: { resolveDir: root, loader: "tsx", contents: `
      import React from 'react';import{createRoot}from'react-dom/client';import{QueryClient,QueryClientProvider}from'@tanstack/react-query';
      import Detail from'@/app/loans/servicing/[id]/page';import'@/app/globals.css';import'@/app/app-extras.css';
      const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
      createRoot(document.getElementById('root')).render(<QueryClientProvider client={client}><Detail params={{id:'facility-1'}}/></QueryClientProvider>);` },
    bundle: true, write: false, outdir: "fixture", format: "iife", platform: "browser", jsx: "automatic",
    alias: { "@": path.join(root, "src") }, external: ["/images/*", "/fonts/*", "/icons/*"],
    define: { "process.env.NODE_ENV": '"production"', "process.env.NEXT_PUBLIC_API_URL": JSON.stringify(origin) },
    plugins: [{ name: "staff-session", setup(build: { onResolve: Function; onLoad: Function }) {
      build.onResolve({ filter: /^@\/components\/loan-portal\/CustomerPortalSettings$/ }, () => ({ path: "CustomerPortalSettings", namespace: "tools" }));
      build.onResolve({ filter: /^@\/components\/loans\/(LoanPayments|LoanDocuments|LoanCollectionPolicy|LoanCommunications|LoanEconomics)$/ }, (args: { path: string }) => ({ path: args.path.split("/").at(-1), namespace: "tools" }));
      build.onLoad({ filter: /.*/, namespace: "tools" }, (args: { path: string }) => ({ resolveDir: root, loader: "tsx", contents: `export function ${args.path === "LoanDocuments" ? "LoanReferences" : args.path}(){return <div>Existing staff tool</div>}` }));
      build.onResolve({ filter: /^next\/navigation$/ }, () => ({ path: "router", namespace: "fixture" }));
      build.onResolve({ filter: /^next\/link$/ }, () => ({ path: "link", namespace: "fixture" }));
      build.onResolve({ filter: /^@\/hooks\/useApi$/ }, () => ({ path: "api", namespace: "fixture" }));
      build.onLoad({ filter: /.*/, namespace: "fixture" }, (args: { path: string }) => ({ resolveDir: root, loader: "tsx", contents: args.path === "router" ? "export const useRouter=()=>({push:()=>{}})" : args.path === "link" ? "export default function Link({href,children,...props}){return <a href={href} {...props}>{children}</a>}" : `
        import{useSyncExternalStore}from'react';import{api}from'@/lib/api';
        const snapshot=()=>window.fixtureScope||'staff-a';const subscribe=fn=>{window.addEventListener('auth-change',fn);return()=>window.removeEventListener('auth-change',fn)};
        export function useCurrentUser(){const scope=useSyncExternalStore(subscribe,snapshot,snapshot);return{authReady:true,authScope:scope,data:{id:scope,role:location.search.includes('underwriter')?'loan_exec':'super_admin',name:'Desk Staff'}}}
        export const useAuthedApi=()=>((p,o)=>api(p,{...o,retryDelaysMs:[],authToken:snapshot()}));` }));
    } }],
  });
  script = result.outputFiles.find((file: { path: string }) => file.path.endsWith(".js")).text;
  css = result.outputFiles.find((file: { path: string }) => file.path.endsWith(".css")).text;
});

const members = [
  { id: "member-a", name: "Alex Investor", email: "alex@example.test", status: "approved", gate: { cleared: true } },
  { id: "member-b", name: "Blair Investor", email: "blair@example.test", status: "waiting", gate: { cleared: false, waiting_period_ends_at: "2026-12-20T12:00:00Z" } },
  { id: "member-c", name: "Casey Investor", email: "casey@example.test", status: "suspended", gate: { cleared: false } },
];
const nativeDocument = { id: "accepted_terms:terms-1", kind: "accepted_terms", title: "Accepted terms v2", file_name: "accepted-terms-v2.pdf", content_type: "application/pdf", size_bytes: null, created_at: "2026-10-01", download_kind: "pdf", download_path: base + "/documents/accepted_terms%3Aterms-1/content", can_unlink: false };

async function setup(page: Page, options: { uploadFailure?: boolean; memberError?: boolean } = {}) {
  const calls: { path: string; method: string; body: unknown; token: string | undefined }[] = [];
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  const active = new Set(["member-a"]);
  const linked = new Set<string>();
  let storageWrites = 0, completionCalls = 0;
  await page.context().route("https://files.example.test/**", route => route.fulfill({ contentType: "text/plain", body: "Shared document" }));
  await page.route(origin + "/**", async route => {
    const request = route.request(), url = new URL(request.url()), path = url.pathname;
    if (path === "/fixture.js") return route.fulfill({ contentType: "text/javascript", body: script });
    if (path === "/fixture.css") return route.fulfill({ contentType: "text/css", body: css });
    if (path === "/loans/servicing/facility-1") return route.fulfill({ contentType: "text/html", body: '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"></head><body><div class="app" style="display:block;padding:16px"><div id="root"></div></div><script src="/fixture.js"></script></body></html>' });
    if (path === "/storage/new-file" && request.method() === "PUT") { storageWrites++; return route.fulfill({ body: "" }); }
    if (!path.startsWith("/api/v1/")) return route.abort();
    const apiPath = path.slice(7), method = request.method();
    const body = request.postData() ? request.postDataJSON() : null;
    const token = request.headers().authorization;
    calls.push({ path: apiPath + url.search, method, body, token });
    const json = (data: unknown) => route.fulfill({ json: data });
    if (apiPath === "/servicing/loans/facility-1") return json({ id: "facility-1", profile_id: "profile-1", business_name: "Pilot Hotel", borrower_name: "Alex Borrower", status: "current", original_principal_cents: 1000000, outstanding_principal_cents: 900000, next_due_cents: 10000, next_due_on: "2027-01-01", past_due_cents: 0, days_past_due: 0, maturity_date: "2027-10-01", rate_pct: 8.25 });
    if (apiPath === "/capital/admin/members") {
      if (options.memberError) return route.fulfill({ status: 503, json: { detail: "Member lookup unavailable" } });
      const q = url.searchParams.get("q")?.toLowerCase() ?? "";
      return json(members.filter(item => `${item.name} ${item.email}`.toLowerCase().includes(q)));
    }
    if (apiPath === base + "/investors") return json({ items: token === "Bearer staff-b" ? [] : members.map(item => ({ member_id: item.id, user_id: "user-" + item.id, name: item.name, email: item.email, status: item.status, cleared: item.gate.cleared, assigned: active.has(item.id), granted_at: active.has(item.id) ? "2026-12-02T12:00:00Z" : null, revoked_at: null })) });
    if (apiPath.startsWith(base + "/investors/") && method === "PUT") {
      const memberId = apiPath.split("/").at(-1)!, member = members.find(item => item.id === memberId)!;
      if (body.active) active.add(memberId); else active.delete(memberId);
      return json({ member_id: memberId, name: member.name, email: member.email, cleared: member.gate.cleared, status: member.status, assigned: body.active });
    }
    if (apiPath === base + "/documents" && method === "GET") return json({ bucket: { id: "bucket-1", name: "Pilot Hotel documents" }, items: [nativeDocument, ...[...linked].map(id => ({ id: "bucket:" + id, kind: "bucket", title: id === "file-new" ? "Investor update.txt" : "Appraisal.pdf", file_name: "Appraisal.pdf", content_type: "application/pdf", size_bytes: 1024, created_at: "2026-12-02", can_unlink: true, bucket_file_id: id, download_kind: "signed_url", download_path: base + "/documents/bucket%3A" + id + "/url" }))] });
    if (apiPath === base + "/document-candidates") {
      const q = url.searchParams.get("q") ?? "";
      return json({ items: q && !"appraisal.pdf".includes(q.toLowerCase()) ? [] : [{ id: "file-a", file_name: "Appraisal.pdf", content_type: "application/pdf", size_bytes: 1024, created_at: "2026-11-01", preview_path: "/application-profiles/profile-1/evidence/files/file-a/url", linked: linked.has("file-a") }], has_more: false });
    }
    if (apiPath === "/application-profiles/profile-1/evidence/files/file-a/url" && method === "GET")
      return json({ url: "https://files.example.test/preview.pdf", expires_in: 60 });
    if (apiPath === base + "/documents/upload-init") return json({ file_id: "file-new", upload_url: origin + "/storage/new-file", required_headers: { "Content-Type": "text/plain" } });
    if (apiPath === base + "/documents/upload-complete") {
      completionCalls++;
      if (options.uploadFailure && completionCalls === 1) return route.fulfill({ status: 503, json: { detail: "Confirmation interrupted; retry this upload." } });
      linked.add("file-new"); return json({ ok: true, file_id: "file-new" });
    }
    if (apiPath.startsWith(base + "/documents/") && method === "PUT") { const id = apiPath.split("/").at(-1)!; if (body.active) linked.add(id); else linked.delete(id); return json({ ok: true }); }
    if (apiPath === base + "/documents/bucket%3Afile-a/url" && method === "POST") return json({ url: "https://files.example.test/appraisal.pdf", expires_in_seconds: 60 });
    if (apiPath === nativeDocument.download_path) return route.fulfill({ contentType: "application/pdf", body: "%PDF-1.4\n%%EOF" });
    throw new Error("Unexpected API request " + method + " " + apiPath);
  });
  return { calls, errors, get storageWrites() { return storageWrites; } };
}

async function openInvestorSection(page: Page, name: "Investor access" | "Investor documents") {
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

test("super admins assign pending members and remove investor access", async ({ page }) => {
  const fixture = await setup(page);
  await page.goto(origin + "/loans/servicing/facility-1");
  await openInvestorSection(page, "Investor access");
  await expect(page.getByRole("button", { name: "Remove access for Alex Investor" })).toBeVisible();
  await page.getByLabel("Find a marketplace investor").fill("blair@example.test");
  await page.getByLabel("Investor", { exact: true }).selectOption("member-b");
  await expect(page.getByText(/waiting period ends Dec 20, 2026/i)).toBeVisible();
  await page.getByRole("button", { name: "Assign investor", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Access starts after marketplace approval" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Remove access for Blair Investor" })).toBeVisible();
  await page.getByRole("button", { name: "Remove access for Alex Investor" }).click();
  await expect(page.getByRole("button", { name: "Remove access for Alex Investor" })).toHaveCount(0);
  expect(fixture.calls.filter(call => call.method === "PUT").map(call => call.body)).toEqual([{ active: true }, { active: false }]);
  expect(fixture.calls.some(call => call.path.includes("q=blair%40example.test"))).toBeTruthy();
  expect(fixture.errors).toEqual([]);
});

test("suspended members cannot be newly assigned", async ({ page }) => {
  await setup(page);
  await page.goto(origin + "/loans/servicing/facility-1");
  await openInvestorSection(page, "Investor access");
  await expect(page.getByRole("option", { name: /Casey Investor/ })).toHaveJSProperty("disabled", true);
  await expect(page.getByRole("button", { name: "Assign investor", exact: true })).toBeDisabled();
});

test("member lookup failure blocks assignment and can be retried", async ({ page }) => {
  const options = { memberError: true };
  const fixture = await setup(page, options);
  await page.goto(origin + "/loans/servicing/facility-1");
  await openInvestorSection(page, "Investor access");
  await expect(page.getByRole("alert").filter({ hasText: "Marketplace members could not be loaded" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Assign investor", exact: true })).toBeDisabled();
  expect(fixture.calls.filter(call => call.method === "PUT")).toHaveLength(0);
  options.memberError = false;
  await page.getByRole("button", { name: "Retry member lookup" }).click();
  await expect(page.getByLabel("Investor", { exact: true })).toBeEnabled();
});

test("shared documents link and unlink while exact loan documents stay automatic", async ({ page }) => {
  const fixture = await setup(page);
  await page.goto(origin + "/loans/servicing/facility-1");
  await openInvestorSection(page, "Investor documents");
  await expect(page.getByText("Accepted terms v2", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /Unlink investor document Accepted/ })).toHaveCount(0);
  const trigger = page.getByRole("button", { name: "Bucket file", exact: true });
  const picker = page.getByRole("dialog", { name: "Bucket file file picker" });
  await trigger.click();
  await picker.getByRole("option", { name: /Appraisal\.pdf/ }).click();
  await picker.getByRole("button", { name: "Use file", exact: true }).click();
  await page.getByRole("button", { name: "Link selected file" }).click();
  await expect(page.getByRole("button", { name: "Unlink investor document Appraisal.pdf" })).toBeVisible();
  await trigger.click();
  await expect(picker.getByRole("option", { name: /Appraisal\.pdf.*Already shared/ })).toBeDisabled();
  await picker.getByRole("button", { name: "Cancel", exact: true }).click();
  const popupEvent = page.waitForEvent("popup");
  await page.getByRole("button", { name: "Open investor document Appraisal.pdf" }).click();
  const popup = await popupEvent;
  await expect(popup).toHaveURL("https://files.example.test/appraisal.pdf");
  await popup.close();
  expect(fixture.calls.some(call => call.path.endsWith("/documents/bucket%3Afile-a/url") && call.method === "POST")).toBeTruthy();
  await page.getByRole("button", { name: "Unlink investor document Appraisal.pdf" }).click();
  await expect(page.getByRole("button", { name: "Unlink investor document Appraisal.pdf" })).toHaveCount(0);
  const event = page.waitForEvent("download");
  await page.getByRole("button", { name: "Open investor document Accepted terms v2" }).click();
  expect((await event).suggestedFilename()).toBe("accepted-terms-v2.pdf");
  expect(fixture.calls.filter(call => call.method === "PUT").map(call => call.body)).toEqual([{ active: true }, { active: false }]);
  expect(fixture.errors).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBeTruthy();
});

test("upload retry confirms the stored file without uploading the bytes again", async ({ page }) => {
  const fixture = await setup(page, { uploadFailure: true });
  await page.goto(origin + "/loans/servicing/facility-1");
  await openInvestorSection(page, "Investor documents");
  await page.getByLabel("New investor document", { exact: true }).setInputFiles({ name: "Archive.zip", mimeType: "application/zip", buffer: Buffer.from("archive") });
  await expect(page.getByRole("alert").filter({ hasText: "Extract ZIP archives" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Upload and share file" })).toBeDisabled();
  await page.getByLabel("New investor document", { exact: true }).setInputFiles({ name: "Investor update.txt", mimeType: "text/plain", buffer: Buffer.from("Loan status update") });
  await page.getByRole("button", { name: "Upload and share file" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Confirmation interrupted" })).toBeVisible();
  await page.getByRole("button", { name: "Retry sharing uploaded file" }).click();
  await expect(page.getByRole("status").filter({ hasText: "File uploaded and shared" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Unlink investor document Investor update.txt" })).toBeVisible();
  expect(fixture.storageWrites).toBe(1);
  const initializations = fixture.calls.filter(call => call.path === base + "/documents/upload-init");
  expect(initializations).toHaveLength(1);
  expect(initializations[0].body).toMatchObject({ file_name: "Investor update.txt", content_type: "text/plain", size_bytes: 18, idempotency_key: expect.any(String) });
  expect(fixture.calls.filter(call => call.path === base + "/documents/upload-complete").map(call => call.body)).toEqual([{ file_id: "file-new" }, { file_id: "file-new" }]);
  expect(fixture.errors).toEqual([]);
});

test("underwriters have no investor or customer setup tools in the tabs or More menu", async ({ page }) => {
  const fixture = await setup(page);
  await page.goto(origin + "/loans/servicing/facility-1?underwriter=1");
  await expect(page.getByRole("tab", { name: "Payments", exact: true })).toBeVisible();
  const restricted = /Investor|Customer access|Wire & ACH instructions/i;
  await expect(page.getByRole("tab", { name: restricted })).toHaveCount(0);
  const more = page.getByRole("button", { name: "More loan sections" });
  if (await more.isVisible()) {
    await more.click();
    await expect(page.getByRole("menuitem").first()).toBeVisible();
    await expect(page.getByRole("menuitem", { name: restricted })).toHaveCount(0);
  }
  expect(fixture.calls.some(call => call.path.startsWith("/capital/") ||
    call.path.startsWith("/admin/client-access/") || call.path.endsWith("/instructions"))).toBeFalsy();
});

test("switching staff sessions clears assignments and form selections", async ({ page }) => {
  const fixture = await setup(page);
  await page.goto(origin + "/loans/servicing/facility-1");
  await openInvestorSection(page, "Investor access");
  await page.getByLabel("Investor", { exact: true }).selectOption("member-b");
  await page.evaluate(() => { (window as Window & { fixtureScope?: string }).fixtureScope = "staff-b"; window.dispatchEvent(new Event("auth-change")); });
  await expect(page.getByLabel("Investor", { exact: true })).toHaveValue("");
  await expect(page.getByText("No investors are assigned to this loan.")).toBeVisible();
  expect(fixture.calls.filter(call => call.path === base + "/investors").map(call => call.token)).toContain("Bearer staff-b");
  expect(fixture.errors).toEqual([]);
});
