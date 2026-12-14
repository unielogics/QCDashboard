import { expect, test, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import path from "node:path";

const fixtureOrigin = "https://partner-files.test";
const firmId = "0a000000-0000-4000-8000-000000000000";
const draftId = "0d000000-0000-4000-8000-000000000000";
const intakeId = "0f000000-0000-4000-8000-000000000000";
const profileId = "0b000000-0000-4000-8000-000000000000";
let fixtureScript: Uint8Array;
let fixtureCss: Uint8Array;
let pdfWorkerPath: string;

function singlePagePdf() {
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
  pdfWorkerPath = require.resolve("pdfjs-dist/legacy/build/pdf.worker.min.mjs");
  const mocks: Record<string, string> = {
    "@/hooks/useApi": `
      import { ApiError } from "@/lib/api";
      const call = async (path, options) => {
        const response = await fetch(path, options);
        if (!response.ok) throw new ApiError(response.status, "Fixture request denied");
        return response.json();
      };
      export const useAuthedApi = () => call;
      export const useCurrentUser = () => ({
        data: window.actor, isPending: false, authReady: true, authScope: "partner-session"
      });
    `,
    "@/hooks/useReferralPrograms": "export const useReferralPrograms = () => ({data: []});",
    "next/dynamic": `import React,{lazy,Suspense}from"react";export default loader=>{const C=lazy(async()=>{const m=await loader();return typeof m==="function"?{default:m}:m});return p=><Suspense fallback={null}><C {...p}/></Suspense>}`,
    "next/link": "export default function Link({ href, children, ...props }) { return <a href={href} {...props}>{children}</a>; }",
    "next/navigation": "export const usePathname = () => location.pathname;",
  };
  const result = await esbuild.build({
    stdin: {
      resolveDir: root,
      loader: "tsx",
      contents: `
        import { useState } from "react";
        import { createRoot } from "react-dom/client";
        import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
        import { PartnerFileDirectory } from "@/components/broker/workspace/PartnerFileDirectory";
        import { PartnerWorkspaceNav } from "@/components/broker/workspace/PartnerWorkspaceNav";
        import { usePartnerFirmWorkspace } from "@/hooks/usePartnerRead";

        function Files() {
          const workspace = usePartnerFirmWorkspace();
          const [opened, setOpened] = useState("");
          return <>
            <PartnerWorkspaceNav />
            {workspace.checking ? <p role="status">Checking workspace</p> : workspace.eligible
              ? <PartnerFileDirectory initialStatus="all" compactSubmittedFiles={workspace.data?.company.portal_type === "accountant"}
                  submittedLinkId={new URLSearchParams(location.search).get("submitted")}
                  onCloseSubmittedLink={() => history.replaceState(null, "", location.pathname)}
                  onOpen={setOpened} onStartFile={() => {}} onConvert={() => {}} />
              : <p>Open your personal pipeline</p>}
            {opened && <output>Opened {opened}</output>}
          </>;
        }
        const client = new QueryClient();
        window.addEventListener("fixture:invalidate", () => {
          void client.invalidateQueries({ queryKey: ["partner-workspace"] });
        });
        createRoot(document.querySelector("#root")).render(
          <QueryClientProvider client={client}><Files /></QueryClientProvider>
        );
      `,
    },
    outdir: "partner-files-fixture",
    bundle: true,
    write: false,
    platform: "browser",
    format: "iife",
    jsx: "automatic",
    alias: { "@": path.join(root, "src") },
    loader: { ".module.css": "local-css", ".woff2": "dataurl" },
    define: { "process.env": '{"NODE_ENV":"production"}', "process.env.NODE_ENV": '"production"' },
    logLevel: "silent",
    plugins: [{
      name: "firm-files-fixture",
      setup(build: { onResolve: (options: { filter: RegExp }, callback: (args: { path: string }) => unknown) => void; onLoad: (options: { filter: RegExp; namespace: string }, callback: (args: { path: string }) => unknown) => void }) {
        build.onResolve({ filter: /.*/ }, args => args.path in mocks ? { path: args.path, namespace: "mock" } : undefined);
        build.onLoad({ filter: /.*/, namespace: "mock" }, args => ({ contents: mocks[args.path], loader: "tsx", resolveDir: root }));
      },
    }],
  });
  fixtureScript = result.outputFiles.find((file: { path: string }) => file.path.endsWith(".js"))!.contents;
  fixtureCss = result.outputFiles.find((file: { path: string }) => file.path.endsWith(".css"))!.contents;
});

async function openFiles(
  page: Page, firmApproved: boolean, role = "broker",
  options: { portal?: "accountant" | "broker"; denied?: boolean; canUpload?: boolean; search?: string; withDocuments?: boolean; retryNotes?: boolean } = {},
) {
  const calls: Array<{ path: string; method: string; body?: Record<string, unknown> | null }> = [];
  let received = false;
  let noteFailed = false;
  const notes = [{ id: "qc-message", body: "Please add the latest bank statement.", author_name: "Qualified Commercial", created_at: "2026-12-12", author_kind: "qc" }];
  const pdfs = [
    { id: "return-a", file_name: "Authorized return.pdf", content_type: "application/pdf", size_bytes: 140, received_at: "2026-12-12", preview_available: true },
    { id: "return-b", file_name: "Authorized statement.pdf", content_type: "application/pdf", size_bytes: 200, received_at: "2026-12-12", preview_available: true },
    { id: "other", file_name: "Restricted document.pdf", content_type: "application/pdf", size_bytes: 200, received_at: "2026-12-12", preview_available: false },
  ];
  const additionalDocument = { id: "supplement", file_name: "additional.txt", content_type: "text/plain", size_bytes: 17, received_at: "2026-12-12" };
  await page.route("**/*", async route => {
    const request = route.request();
    const { origin, pathname, search } = new URL(request.url());
    if (origin !== fixtureOrigin) return route.abort();
    if (pathname === "/fixture.js") return route.fulfill({ body: Buffer.from(fixtureScript), contentType: "application/javascript" });
    if (pathname === "/fixture.css") return route.fulfill({ body: Buffer.from(fixtureCss), contentType: "text/css" });
    if (pathname === "/pdfjs/pdf.worker.min.mjs") return route.fulfill({ path: pdfWorkerPath, contentType: "application/javascript" });
    if (pathname === "/fixture.pdf") return route.fulfill({ contentType: "application/pdf", body: singlePagePdf() });
    if (pathname === "/favicon.ico") return route.fulfill({ status: 204 });
    if (pathname === "/broker/ai-underwriter-leads") {
      const actor = { id: "broker-user", role, account_status: "active", referral_partner_company_id: firmId };
      return route.fulfill({
        contentType: "text/html",
        body: `<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script>window.actor=${JSON.stringify(actor)};</script><script src="/fixture.js"></script>`,
      });
    }

    calls.push({ path: pathname + search, method: request.method() });
    if (pathname === "/partner-workspace/me") {
      return route.fulfill(firmApproved ? { json: { company: { id: firmId, name: "Synthetic Broker Firm", portal_type: options.portal ?? "broker" }, is_admin: false } }
        : { status: 403, json: { detail: "Firm standing required" } });
    }
    if (pathname === `/partner-workspace/application-drafts/${draftId}/business-ein`) {
      return route.fulfill({ status: 403, json: { detail: "Document access required" } });
    }
    if (pathname === `/application-profiles/${profileId}/business-ein`) {
      return route.fulfill({ json: { ein: "123456789", conflict: false } });
    }
    if (pathname === `/partner-workspace/files/${intakeId}`) {
      if (options.denied) return route.fulfill({ status: 404, json: { detail: "File not found" } });
      return route.fulfill({ json: {
        id: intakeId, reference: "QF-SUBMITTED", business_name: "Synthetic Submitted", company_name: "Synthetic Broker Firm",
        status: "needs_info", submitted_at: "2026-12-12", approved_amount: 95000,
        submission: { contact_name: "Synthetic Owner", email: "synthetic@example.test", phone: "9735550148",
          program_name: "Working capital", requested_amount: 120000, loan_purpose: "Operating expenses" },
        documents: [...(options.withDocuments ? pdfs : []), ...(received ? [additionalDocument] : [])],
        notes, qc_comments: notes.filter(note => note.author_kind === "qc"),
        can_upload_documents: options.canUpload ?? true,
      } });
    }
    const filePath = `/partner-workspace/files/${intakeId}`;
    if (options.withDocuments && pdfs.some(pdf => pdf.preview_available && pathname === `${filePath}/documents/${pdf.id}/preview`)) {
      return route.fulfill({ json: { url: fixtureOrigin + "/fixture.pdf" } });
    }
    if (pathname === `${filePath}/notes` && request.method() === "POST") {
      const body = request.postDataJSON();
      calls.at(-1)!.body = body;
      if (options.retryNotes && !noteFailed) {
        noteFailed = true;
        return route.fulfill({ status: 503, json: { detail: "Synthetic temporary issue" } });
      }
      const note = { id: "partner-message", body: body.body, author_name: "Example Accountant", created_at: "2026-12-14", author_kind: "partner" };
      notes.unshift(note);
      return route.fulfill({ json: note });
    }
    if (pathname === `/partner-workspace/files/${intakeId}/files/upload-init`) {
      calls.at(-1)!.body = request.postDataJSON();
      return route.fulfill({ json: { file_id: "supplement", upload_url: fixtureOrigin + "/fixture-storage",
        required_headers: { "Content-Type": "text/plain" }, already_uploaded: false } });
    }
    if (pathname === "/fixture-storage") {
      return route.fulfill({ status: 200 });
    }
    if (pathname === `/partner-workspace/files/${intakeId}/files/complete`) {
      calls.at(-1)!.body = request.postDataJSON();
      received = true;
      return route.fulfill({ json: additionalDocument });
    }
    if (pathname === "/partner-workspace/files") {
      const filters = new URLSearchParams(search);
      const allRows = [
        { id: draftId, kind: "draft", reference: "QD-DRAFT", business_name: "Synthetic Draft", profile_id: null, document_progress: "2 files", status: "draft" },
        { id: intakeId, kind: "file", reference: "QF-SUBMITTED", business_name: "Synthetic Submitted", profile_id: profileId, document_progress: "3 of 5", status: "needs_info" },
      ].map(row => ({ ...row, created_at: "2026-12-12T12:00:00Z" }));
      const matches = allRows.filter(row => `${row.business_name} ${row.reference}`.toLowerCase().includes(filters.get("q")?.toLowerCase() ?? ""));
      const draft = matches.filter(row => row.status === "draft").length;
      const items = filters.get("status") === "draft" ? matches.filter(row => row.status === "draft") : matches;
      return route.fulfill({ json: { items, total: items.length, offset: 0, limit: 25, counts: {
        all: matches.length, draft, with_lender: 0, needs_info: matches.length - draft, decided: 0,
      } } });
    }
    return route.abort();
  });
  await page.goto(fixtureOrigin + "/broker/ai-underwriter-leads" + (options.search ?? ""));
  return calls;
}

test("eligible broker firm files use live counts, exact EIN reads, and existing row destinations", async ({ page }) => {
  const calls = await openFiles(page, true);
  await expect(page.getByText("Synthetic Broker Firm")).toBeVisible();
  if ((page.viewportSize()?.width ?? 0) < 760) {
    const table = page.getByRole("region", { name: "Funding files table" });
    await expect.poll(() => table.evaluate(element => element.scrollWidth > element.clientWidth)).toBe(true);
  }
  await expect(page.getByRole("navigation", { name: "Partner workspace" }).getByRole("link")).toHaveCount(2);
  await expect(page.getByRole("link", { name: "New file", exact: true })).toHaveAttribute("href", "/broker/applications/new");
  await expect(page.getByRole("link", { name: "Synthetic Draft" })).toHaveAttribute("href", `/broker/applications/new?draft=${draftId}`);
  await expect(page.getByRole("row", { name: /Synthetic Draft/ }).getByLabel("EIN unavailable")).toBeVisible();
  await expect(page.getByRole("row", { name: /Synthetic Submitted/ }).getByText("12-3456789")).toBeVisible();
  await expect(page.getByRole("button", { name: "Copy EIN for Synthetic Submitted" })).toBeVisible();
  await page.getByRole("button", { name: "Synthetic Submitted", exact: true }).click();
  await expect(page.getByText(`Opened ${intakeId}`)).toBeVisible();

  await page.route(`**/application-profiles/${profileId}/business-ein`, route => route.fulfill({
    status: 403, json: { detail: "Authority revoked" },
  }));
  await page.evaluate(() => window.dispatchEvent(new Event("fixture:invalidate")));
  await expect(page.getByRole("row", { name: /Synthetic Submitted/ }).getByLabel("EIN unavailable")).toBeVisible();
  await expect(page.getByRole("button", { name: "Copy EIN for Synthetic Submitted" })).toHaveCount(0);

  await page.getByRole("radio", { name: "Draft 1" }).check();
  await expect(page.getByRole("row", { name: /Synthetic Submitted/ })).toHaveCount(0);
  await page.getByRole("searchbox", { name: "Search files" }).fill("no reference");
  await expect(page.getByText(/No files match/)).toBeVisible();
  expect(calls).toContainEqual({ path: "/partner-workspace/files?q=no+reference&status=draft&offset=0&limit=25", method: "GET" });
  expect(calls.every(call => call.method === "GET")).toBe(true);
});

test("a linked broker without active firm standing keeps the personal pipeline", async ({ page }) => {
  const calls = await openFiles(page, false);
  await expect(page.getByText("Open your personal pipeline")).toBeVisible();
  await expect(page.getByRole("heading", { name: "My files" })).toHaveCount(0);
  expect(calls).toEqual([{ path: "/partner-workspace/me", method: "GET" }]);
});

test("employees use the portal branding of their approved firm", async ({ page }) => {
  await openFiles(page, true, "professional_referral_partner");
  await expect(page.getByText("Broker portal", { exact: true })).toBeVisible();
  await expect(page.getByText("Accountant portal", { exact: true })).toHaveCount(0);
});

test("the accountant opens the compact submitted file and uploads a supplement to that exact file", async ({ page }) => {
  const calls = await openFiles(page, true, "dealer_partner", { portal: "accountant" });
  const search = page.getByRole("searchbox", { name: "Search files" });
  await search.fill("Submitted");
  await page.getByRole("cell", { name: "QF-SUBMITTED", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Synthetic Submitted", exact: true })).toBeFocused();
  await expect(page.getByText("Operating expenses")).toBeVisible();
  await expect(page.getByText("Please add the latest bank statement.")).toBeVisible();
  await page.getByLabel("Choose additional documents").setInputFiles({
    name: "additional.txt", mimeType: "text/plain", buffer: Buffer.from("Synthetic content."),
  });
  await expect(page.getByRole("list", { name: "Documents selected to upload" })).toBeVisible();
  expect(calls.filter(call => call.method !== "GET")).toEqual([]);
  await expect(page.getByRole("button", { name: "Upload to this file" })).toBeDisabled();
  await page.getByLabel("These documents belong to this client.").check();
  await page.getByLabel("Do these documents include tax information?").selectOption("no");
  await page.getByRole("button", { name: "Upload to this file" }).click();
  await expect(page.getByRole("list", { name: "Received documents" }).getByText("additional.txt")).toBeVisible();
  await expect(page.getByRole("status")).toHaveText("One document received.");
  const upload = `/partner-workspace/files/${intakeId}/files`;
  expect(calls.filter(call => call.method !== "GET")).toEqual([
    { method: "POST", path: upload + "/upload-init",
      body: { file_name: "additional.txt", content_type: "text/plain", size_bytes: 18, idempotency_key: expect.any(String), source_confirmed: true, includes_tax_information: false } },
    { method: "PUT", path: "/fixture-storage" },
    { method: "POST", path: upload + "/complete", body: { file_id: "supplement" } },
  ]);
  await page.getByRole("button", { name: "Close submitted file", exact: true }).click();
  await expect(search).toHaveValue("Submitted");
  await expect(page.getByRole("button", { name: "Synthetic Submitted", exact: true })).toBeFocused();
});

test("an unavailable submitted file shows no financial summary, comments or upload controls", async ({ page }) => {
  const calls = await openFiles(page, true, "dealer_partner", { portal: "accountant", denied: true });
  await page.getByRole("button", { name: "Synthetic Submitted", exact: true }).click();
  await expect(page.getByText("This submitted file is no longer available to this account.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Application summary" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Partner channel" })).toHaveCount(0);
  await expect(page.getByLabel("Choose additional documents")).toHaveCount(0);
  expect(calls.every(call => call.method === "GET")).toBe(true);
});

test("the exact submitted file link opens the compact receipt and returns to the list", async ({ page }) => {
  const calls = await openFiles(page, true, "dealer_partner", { portal: "accountant", search: `?submitted=${intakeId}` });
  await expect(page.getByRole("heading", { name: "Synthetic Submitted" })).toBeVisible();
  expect(calls).toContainEqual({ path: `/partner-workspace/files/${intakeId}`, method: "GET" });
  expect(calls.some(call => call.path.startsWith("/partner-workspace/files?"))).toBe(false);
  await page.getByRole("button", { name: "Close submitted file", exact: true }).click();
  await expect(page).toHaveURL(fixtureOrigin + "/broker/ai-underwriter-leads");
  await expect(page.getByRole("heading", { name: "My files" })).toBeVisible();
});

test("the submitted file previews only authorized PDFs and retries a note on the exact Partner channel", async ({ page }) => {
  const calls = await openFiles(page, true, "dealer_partner", { portal: "accountant", withDocuments: true, retryNotes: true });
  const file = page.getByRole("row", { name: /Synthetic Submitted/ });
  await expect(file.getByText("Needs info", { exact: true })).toBeVisible();
  await file.getByRole("button", { name: "Synthetic Submitted", exact: true }).click();
  await expect(page.getByText("Needs info", { exact: true })).toBeVisible();
  await expect(page.getByText("$95,000.00", { exact: true })).toBeVisible();
  const detailPath = `/partner-workspace/files/${intakeId}`;
  expect(calls.some(call => call.path.endsWith("/preview"))).toBe(false);
  await expect(page.getByRole("button", { name: "View Restricted document.pdf" })).toHaveCount(0);

  for (const [id, name] of [["return-a", "Authorized return.pdf"], ["return-b", "Authorized statement.pdf"]]) {
    await page.getByRole("button", { name: "View " + name }).click();
    const preview = page.getByRole("dialog", { name });
    await expect(preview).toBeVisible();
    await expect(preview.locator("canvas").first()).toBeVisible();
    expect(calls).toContainEqual({ path: detailPath + "/documents/" + id + "/preview", method: "GET" });
    await preview.getByRole("button", { name: "Close review" }).click();
    await expect(preview).toHaveCount(0);
  }

  const body = "The bank statements are attached.";
  await page.getByRole("textbox", { name: "Note to Qualified Commercial" }).fill(body);
  expect(calls.some(call => call.method === "POST")).toBe(false);
  await page.getByRole("button", { name: "Post note" }).click();
  await expect(page.getByRole("alert")).toHaveText("The note could not be posted. Try again.");
  await page.getByRole("button", { name: "Post note" }).click();
  await expect(page.getByRole("status")).toHaveText("Note posted to the Partner channel.");
  const thread = page.getByRole("region", { name: "Partner channel" });
  await expect(thread.getByText(body, { exact: true })).toBeVisible();
  await expect(thread.getByText("Please add the latest bank statement.")).toBeVisible();
  const writes = calls.filter(call => call.method === "POST");
  expect(writes).toHaveLength(2);
  expect(writes[0]).toEqual({ path: detailPath + "/notes", method: "POST", body: { body, idempotency_key: expect.any(String) } });
  expect(writes[1]).toEqual(writes[0]);
  await page.getByRole("button", { name: "Close submitted file", exact: true }).click();
  await expect(page.getByRole("button", { name: "Synthetic Submitted", exact: true })).toBeFocused();
});
