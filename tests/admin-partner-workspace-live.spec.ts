import { expect, test, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import path from "node:path";
import type { PartnerApplicationDraft } from "../src/lib/partnerApplicationDraft";

const origin = "https://live-partner-cockpit.test";
const workspace = "/admin/partner-workspace";
const api = "/partner-workspace";
const dated = "2026-12-12T12:00:00Z";
const firms = [
  { id: "10000000-0000-4000-8000-000000000001", name: "Sterling Accounting", file: "10000000-0000-4000-8000-000000000011",
    business: "Sterling Supply LLC", paid: 181234, approved: 91000 },
  { id: "10000000-0000-4000-8000-000000000002", name: "Meridian Accounting", file: "10000000-0000-4000-8000-000000000022",
    business: "Meridian Manufacturing Inc", paid: 294567, approved: 87000 },
] as const;
const [sterling, meridian] = firms;
const draftId = "10000000-0000-4000-8000-000000000004";
const draftRevision = 4;
const documentId = "10000000-0000-4000-8000-000000000003";
const documentName = "Authorized bank statement.pdf";
const sampleNames = /Whitfield & Lane|Harborline Supply|Lakeshore Fabrication/;

type Firm = typeof firms[number];
type Call = { method: string; path: string; company: string | null; cockpit: string | null; body?: unknown };
type Note = { id: string; author_name: string; author_kind: "qc"; body: string; created_at: string };
let script: Uint8Array;
let css: Uint8Array;
let pdfWorker: string;

function fixturePdf() {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 250 250] /Resources << >> /Contents 4 0 R >>",
    "<< /Length 0 >>\nstream\nendstream",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const offset = pdf.length;
    pdf += (index + 1) + " 0 obj\n" + object + "\nendobj\n";
    return offset;
  });
  const xref = pdf.length;
  pdf += "xref\n0 5\n0000000000 65535 f \n";
  pdf += offsets.map(offset => String(offset).padStart(10, "0") + " 00000 n \n").join("");
  return pdf + "trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n";
}

test.beforeAll(async () => {
  const root = process.cwd();
  const require = createRequire(path.join(root, "package.json"));
  const viteRequire = createRequire(createRequire(require.resolve("vitest/package.json")).resolve("vite/package.json"));
  const esbuild = viteRequire("esbuild");
  pdfWorker = require.resolve("pdfjs-dist/legacy/build/pdf.worker.min.mjs");
  const mocks: Record<string, string> = {
    "@/hooks/useApi": `
      import { ApiError } from "@/lib/api";
      const call = async (path, options) => {
        const response = await fetch(path, options);
        if (!response.ok) throw new ApiError(response.status, "Fixture access denied");
        return response.json();
      };
      export const useAuthedApi = () => call;
      export const useCurrentUser = () => ({
        data: window.actor, isPending: false, authReady: true, authScope: "admin-cockpit-session"
      });`,
    "@/lib/consoleAuth": "export const useConsoleAuth = () => ({isLoaded:true,isSignedIn:true});",
    "@/hooks/useReferralPrograms": "export const useReferralPrograms = () => ({data: []}); export const REFERRAL_TYPE_LABELS = {};",
    "next/dynamic": `import React,{lazy,Suspense}from"react";export default loader=>{const C=lazy(async()=>{const m=await loader();return typeof m==="function"?{default:m}:m});return p=><Suspense fallback={null}><C {...p}/></Suspense>}`,
    "next/navigation": `
      import { useSyncExternalStore } from "react";
      const observe = callback => { window.addEventListener("popstate", callback); return () => window.removeEventListener("popstate", callback); };
      const useLocation = () => useSyncExternalStore(observe, () => window.location.href);
      const navigate = (href, replace = false) => {
        history[replace ? "replaceState" : "pushState"](null, "", href);
        window.dispatchEvent(new PopStateEvent("popstate"));
      };
      const router = {push: navigate, replace: href => navigate(href, true), back: () => history.back(), refresh: () => {}};
      export const useSearchParams = () => new URL(useLocation()).searchParams;
      export const usePathname = () => new URL(useLocation()).pathname;
      export const useRouter = () => router;`,
    "next/link": `
      import { useRouter } from "next/navigation";
      export default function Link({href, children, onClick, ...props}) {
        const router = useRouter();
        return <a href={href} {...props} onClick={event => {
          onClick?.(event);
          if (!event.defaultPrevented && new URL(href, location.href).pathname === location.pathname) {
            event.preventDefault();
            router.push(href);
          }
        }}>{children}</a>;
      }`,
  };
  const result = await esbuild.build({
    stdin: { resolveDir: root, loader: "tsx", contents: `
      import {createRoot} from "react-dom/client";
      import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
      import AdminPartnerWorkspacePage from "@/app/admin/partner-workspace/page";
      import { BackgroundSaveProvider } from "@/components/shell/BackgroundSaveProvider";
      import { SessionActivityProvider } from "@/components/shell/SessionActivityProvider";
      import "@/app/globals.css";
      import "@/app/app-extras.css";
      const client = new QueryClient({defaultOptions:{queries:{retry:false}}});
      createRoot(document.querySelector("#root")).render(<QueryClientProvider client={client}>
        <SessionActivityProvider><BackgroundSaveProvider><AdminPartnerWorkspacePage /></BackgroundSaveProvider></SessionActivityProvider>
      </QueryClientProvider>);` },
    outdir: "admin-partner-live-fixture",
    bundle: true, write: false, platform: "browser", format: "iife", jsx: "automatic", logLevel: "silent",
    alias: { "@": path.join(root, "src") },
    loader: { ".module.css": "local-css", ".woff2": "dataurl" },
    define: { "process.env": '{"NODE_ENV":"production"}', "process.env.NODE_ENV": '"production"' },
    plugins: [{
      name: "admin-partner-live-fixture",
      setup(build: { onResolve: (options: { filter: RegExp }, callback: (args: { path: string }) => unknown) => void; onLoad: (options: { filter: RegExp; namespace: string }, callback: (args: { path: string }) => unknown) => void }) {
        build.onResolve({ filter: /.*/ }, args => args.path in mocks ? { path: args.path, namespace: "mock" } : undefined);
        build.onLoad({ filter: /.*/, namespace: "mock" }, args => ({ contents: mocks[args.path], loader: "tsx", resolveDir: root }));
      },
    }],
  });
  script = result.outputFiles.find((file: { path: string }) => file.path.endsWith(".js")).contents;
  css = result.outputFiles.find((file: { path: string }) => file.path.endsWith(".css")).contents;
});

function cockpitUrl(firm: Firm, panel: "files" | "payments" | "new", submitted?: string) {
  const params = new URLSearchParams({ account: "cpa", firm: firm.id, panel });
  if (submitted) params.set("submitted", submitted);
  return origin + workspace + "?" + params;
}

function handoffDraft(): PartnerApplicationDraft {
  const client = { full_name: "Synthetic Client", email: "client@example.test", phone: "9735550148", business_name: sterling.business };
  return {
    id: draftId, company_id: sterling.id, source_revision: 0, revision: draftRevision, status: "draft", client,
    fields: { variant: "main_street", ...client },
    field_sources: {}, files: [], prefill: { status: "idle", suggestions: {}, warnings: [], mixed_entities: false },
    authority: { source: "partner_recorded", revoked_at: null, snapshot: {
      consent_version: "tax-migration-evidence-v1", purpose: "Prepare the funding application", recipient: "Qualified Commercial",
      scopes: ["view_financial_documents", "upload_financial_documents", "prepare_financial_forms", "submit_to_qc"],
      source_reference: "Synthetic signed authorization", consent_obtained_at: new Date(Date.now() - 86_400_000).toISOString(),
      expires_at: null, data_categories: ["Business financial statements"], tax_information_included: false, tax_consent_reference: null,
      use_authorized: true, disclosure_authorized: true, attested: true, jurisdiction: "NJ",
    } },
    review: null, expires_at: new Date(Date.now() + 86_400_000).toISOString(), submission: null,
  };
}

async function fixture(page: Page, role = "super_admin") {
  const calls: Call[] = [];
  const denied: string[] = [];
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  const notes = new Map<string, Note[]>();
  const actor = { id: "staff-session-account", name: "Dana Operator", role, account_status: "active" };
  const companyPath = api + "/admin/companies";
  await page.route("**/*", async route => {
    const request = route.request();
    const { origin: requestOrigin, pathname, searchParams } = new URL(request.url());
    if (requestOrigin !== origin) {
      denied.push(pathname);
      return route.abort();
    }
    if (pathname === "/fixture.js") return route.fulfill({ body: Buffer.from(script), contentType: "application/javascript" });
    if (pathname === "/fixture.css") return route.fulfill({ body: Buffer.from(css), contentType: "text/css" });
    if (pathname === "/pdfjs/pdf.worker.min.mjs") return route.fulfill({ path: pdfWorker, contentType: "application/javascript" });
    if (pathname === "/signed-fixture.pdf") return route.fulfill({ contentType: "application/pdf", body: fixturePdf() });
    if (pathname === "/favicon.ico") return route.fulfill({ status: 204 });
    if (pathname === workspace) return route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script>window.actor=${JSON.stringify(actor)};</script><script src="/fixture.js"></script>`,
    });
    const company = searchParams.get("company_id");
    const method = request.method();
    calls.push({ method, path: pathname, company, cockpit: searchParams.get("cockpit") });
    const reject = () => {
      denied.push(pathname);
      return route.fulfill({ status: 403, json: { detail: "No access in fixture" } });
    };
    if (role !== "super_admin") return reject();
    if (method === "GET" && pathname === companyPath && searchParams.get("portal_type") === "accountant") return route.fulfill({ json: {
      items: firms.map(({ id, name }) => ({ id, name, portal_type: "accountant", can_start: true, verified: true })),
    } });
    const firm = firms.find(item => item.id === company);
    if (!firm || searchParams.getAll("company_id").length !== 1) return reject();
    const detailPath = api + "/files/" + firm.file;
    if (method === "POST" && pathname === detailPath + "/qc-comments") {
      const body = request.postDataJSON();
      calls.at(-1)!.body = body;
      if (body.expected_company_id !== firm.id) return reject();
      const note: Note = { id: "qc-cockpit-note", author_name: actor.name, author_kind: "qc", body: body.body, created_at: dated };
      notes.set(firm.id, [note, ...(notes.get(firm.id) ?? [])]);
      return route.fulfill({ json: note });
    }
    const draftPath = api + "/application-drafts/" + draftId;
    if (firm.id === sterling.id && method === "POST" && pathname === draftPath + "/handoff") {
      const body = request.postDataJSON();
      calls.at(-1)!.body = body;
      if (body.expected_revision !== draftRevision || body.firm_handoff_authorized !== true) return reject();
      return route.fulfill({ json: { id: draftId, handed_off_to_firm_at: dated } });
    }
    if (method !== "GET") return reject();
    if (firm.id === sterling.id && pathname === draftPath) return route.fulfill({ json: handoffDraft() });
    if (pathname === api + "/files") return route.fulfill({ json: {
      items: [{ id: firm.file, kind: "file", reference: firm.file, business_name: firm.business, created_at: dated,
        profile_id: null, document_progress: "1 of 1", status: "approved", approved_amount: firm.approved }],
      counts: { all: 1, draft: 0, with_lender: 0, needs_info: 0, decided: 1 }, total: 1, offset: 0, limit: 25,
    } });
    if (pathname === detailPath) return route.fulfill({ json: {
      id: firm.file, reference: firm.file, business_name: firm.business, company_name: firm.name, status: "approved",
      approved_amount: firm.approved, submitted_at: dated, can_upload_documents: false, qc_comments: [], notes: notes.get(firm.id) ?? [],
      submission: { contact_name: "Authorized Example Contact", email: null, phone: null, program_name: "Working capital",
        requested_amount: 100000, loan_purpose: "Synthetic inventory purchase" },
      documents: [
        { id: documentId, file_name: documentName, content_type: "application/pdf", size_bytes: 470, received_at: dated,
          preview_available: true },
        { id: "unavailable-document-id", file_name: "Restricted packet.pdf", content_type: "application/pdf", size_bytes: 500,
          received_at: dated, preview_available: false },
      ],
    } });
    if (pathname === detailPath + "/documents/" + documentId + "/preview") {
      return route.fulfill({ json: { url: origin + "/signed-fixture.pdf" } });
    }
    if (pathname.startsWith(api + "/files/")) return route.fulfill({ status: 404, json: { detail: "File not found" } });
    if (pathname === api + "/earnings" && searchParams.get("cockpit") === "true") return route.fulfill({ json: {
      items: [{ id: firm.file, intake_id: firm.file, business_name: firm.business, program_key: "working_capital",
        agreement_status: "approved", method: "fixed", basis: "flat", value: 6500, projected_cents: firm.paid + 10000,
        earned_cents: firm.paid + 5000, paid_cents: firm.paid, outstanding_cents: 5000, ledger: [] }],
      summary: { projected_cents: firm.paid + 10000, known_projected_cents: firm.paid + 10000, earned_cents: firm.paid + 5000,
        paid_cents: firm.paid, unknown_count: 0, outstanding_cents: 5000, currency: "USD" },
      agreements: [], total: 1, offset: 0, limit: 25,
    } });
    if (pathname === api + "/application-drafts") return route.fulfill({ json: { items: [], total: 0, offset: 0, limit: 20 } });
    return reject();
  });
  return { calls, denied, errors };
}

test("the live cockpit renders the selected firm's files and previews a permitted PDF by exact file ID", async ({ page }) => {
  const { calls, denied, errors } = await fixture(page);
  await page.goto(cockpitUrl(sterling, "files"));
  const directory = page.getByRole("row", { name: new RegExp(sterling.business) });
  await expect(directory.getByText("Approved", { exact: true })).toBeVisible();
  await expect(page.getByText(sampleNames)).toHaveCount(0);
  await directory.getByRole("button", { name: sterling.business }).click();
  await expect(page.getByRole("heading", { name: sterling.business, exact: true })).toBeVisible();
  await expect(page.getByText("$91,000.00", { exact: true })).toBeVisible();
  expect(calls.some(call => call.path.endsWith("/preview"))).toBe(false);
  await expect(page.getByRole("button", { name: "View Restricted packet.pdf" })).toHaveCount(0);
  await expect(page.getByLabel("Choose additional documents")).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Note to Qualified Commercial" })).toHaveCount(0);

  await page.getByRole("button", { name: "View " + documentName }).click();
  const preview = page.getByRole("dialog", { name: documentName });
  await expect(preview.locator("canvas").first()).toBeVisible();
  const detailPath = api + "/files/" + sterling.file;
  expect(calls).toContainEqual({ path: detailPath + "/documents/" + documentId + "/preview", method: "GET", company: sterling.id, cockpit: null });
  await preview.getByRole("button", { name: "Close review" }).click();

  const note = "QC received the client statement.";
  await page.getByRole("textbox", { name: "Note to the firm" }).fill(note);
  expect(calls.some(call => call.method !== "GET")).toBe(false);
  await page.getByRole("button", { name: "Post note", exact: true }).click();
  await expect(page.getByRole("paragraph").and(page.getByText(note, { exact: true }))).toBeVisible();
  expect(calls.filter(call => call.method !== "GET")).toEqual([{
    path: detailPath + "/qc-comments", method: "POST", company: sterling.id, cockpit: null,
    body: { body: note, expected_company_id: sterling.id, idempotency_key: expect.any(String) },
  }]);
  await page.getByRole("button", { name: "Close submitted file" }).click();
  await expect(directory).toBeVisible();
  expect(denied).toEqual([]);
  expect(errors).toEqual([]);
});

test("changing firms discards prior payment and file data and denies a prior-firm file URL", async ({ page }) => {
  const { calls, denied, errors } = await fixture(page);
  await page.goto(cockpitUrl(sterling, "payments"));
  const sourceRow = page.getByRole("row", { name: new RegExp(sterling.business) });
  await expect(sourceRow.getByText("$1,812.34", { exact: true })).toBeVisible();
  expect(calls).toContainEqual({ path: api + "/earnings", method: "GET", company: sterling.id, cockpit: "true" });
  await page.getByRole("link", { name: "Change firm" }).click();
  await expect(page.getByRole("heading", { name: "Choose a firm" })).toBeVisible();
  await expect(sourceRow).toHaveCount(0);
  await page.getByLabel("Firm", { exact: true }).selectOption(meridian.id);
  await page.getByRole("button", { name: "Open workspace" }).click();
  await page.getByRole("link", { name: "My payments", exact: true }).click();
  await expect(page.getByRole("row", { name: new RegExp(meridian.business) }).getByText("$2,945.67", { exact: true })).toBeVisible();
  await expect(sourceRow).toHaveCount(0);
  expect(calls).toContainEqual({ path: api + "/earnings", method: "GET", company: meridian.id, cockpit: "true" });

  await page.evaluate(url => {
    history.pushState(null, "", url);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, cockpitUrl(meridian, "files", sterling.file));
  await expect.poll(() => calls).toContainEqual({ path: api + "/files/" + sterling.file, method: "GET", company: meridian.id, cockpit: null });
  await expect(page.getByRole("heading", { name: sterling.business, exact: true })).toHaveCount(0);
  await expect(page.getByText("Authorized Example Contact")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "View " + documentName })).toHaveCount(0);
  await expect(page.getByText(sampleNames)).toHaveCount(0);
  expect(denied).toEqual([]);
  expect(errors).toEqual([]);
});

test("CPA intake stages locally before reaching the real client authorization form", async ({ page }) => {
  const { calls, denied, errors } = await fixture(page);
  await page.goto(cockpitUrl(sterling, "new"));
  await expect(page.getByRole("heading", { name: "Start a funding file" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Try with sample files" })).toHaveCount(0);
  await page.getByLabel("Browse files").setInputFiles({ name: "Synthetic client statement.pdf", mimeType: "application/pdf", buffer: Buffer.from(fixturePdf()) });
  await expect(page.getByRole("heading", { name: "Documents", exact: true })).toBeVisible();
  await expect(page.getByText("Synthetic client statement.pdf")).toBeVisible();
  await page.getByRole("button", { name: "Record client authorization", exact: true }).click();
  const consent = page.getByRole("dialog", { name: "Client contact and authorization" });
  await expect(consent.getByRole("textbox", { name: "Existing authorization reference" })).toBeVisible();
  await expect(consent.getByRole("button", { name: "Record authority & create draft" })).toBeVisible();
  expect(calls.every(call => call.method === "GET" && !/business-prefill|upload-init|\/submit$/.test(call.path))).toBe(true);
  expect(denied).toEqual([]);
  expect(errors).toEqual([]);
});

test("a nonadmin direct link cannot request any firm, file, or payments data", async ({ page }) => {
  const { calls, denied, errors } = await fixture(page, "professional_referral_partner");
  await page.goto(cockpitUrl(sterling, "payments"));
  await expect(page.getByText("The partner workspace is available to Super Admins.")).toBeVisible();
  await expect(page.getByText(sterling.business)).toHaveCount(0);
  expect(calls).toEqual([]);
  expect(denied).toEqual([]);
  expect(errors).toEqual([]);
});

test("QC hands an authorized draft to the selected firm without submitting it", async ({ page }) => {
  const { calls, denied, errors } = await fixture(page);
  await page.goto(cockpitUrl(sterling, "new") + "&draft=" + draftId + "&step=review");
  const handoff = page.getByRole("button", { name: "Hand off to firm", exact: true });
  await expect(handoff).toBeEnabled();
  await expect(page.getByRole("button", { name: "Submit to QC" })).toHaveCount(0);
  await expect(page.getByLabel("Draft client room PIN")).toHaveCount(0);
  await handoff.click();
  const drawer = page.getByRole("dialog", { name: "Hand off funding draft" });
  await expect(drawer.getByText(sterling.name, { exact: false })).toBeVisible();
  const confirm = drawer.getByRole("button", { name: "Confirm handoff" });
  await expect(confirm).toBeDisabled();
  expect(calls.some(call => call.method !== "GET")).toBe(false);
  await drawer.getByRole("checkbox", { name: "I have the client’s authorization to share this draft and its documents with this firm." }).check();
  expect(calls.some(call => call.method !== "GET")).toBe(false);
  await confirm.click();
  await expect(page.getByRole("heading", { name: "Draft handed off to " + sterling.name })).toBeVisible();
  const files = page.getByRole("link", { name: "Back to My files", exact: true });
  await expect(files).toHaveAttribute("href", new URL(cockpitUrl(sterling, "files")).pathname + new URL(cockpitUrl(sterling, "files")).search);
  expect(calls.filter(call => call.method !== "GET")).toEqual([{
    path: api + "/application-drafts/" + draftId + "/handoff", method: "POST", company: sterling.id, cockpit: null,
    body: { expected_revision: draftRevision, firm_handoff_authorized: true },
  }]);
  expect(denied).toEqual([]);
  expect(errors).toEqual([]);
});
