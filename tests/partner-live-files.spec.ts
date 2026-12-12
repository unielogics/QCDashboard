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

test.beforeAll(async () => {
  const root = process.cwd();
  const require = createRequire(path.join(root, "package.json"));
  const viteRequire = createRequire(createRequire(require.resolve("vitest/package.json")).resolve("vite/package.json"));
  const esbuild = viteRequire("esbuild");
  const mocks: Record<string, string> = {
    "@/hooks/useApi": `
      const call = async (path, options) => {
        const response = await fetch(path, options);
        if (!response.ok) throw new Error("Fixture request denied");
        return response.json();
      };
      export const useAuthedApi = () => call;
      export const useCurrentUser = () => ({
        data: window.actor, isPending: false, authReady: true, authScope: "partner-session"
      });
    `,
    "@/hooks/useReferralPrograms": "export const useReferralPrograms = () => ({data: []});",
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
              ? <PartnerFileDirectory initialStatus="all" onOpen={setOpened} onStartFile={() => {}} onConvert={() => {}} />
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

async function openFiles(page: Page, firmApproved: boolean, role = "broker") {
  const calls: Array<{ path: string; method: string }> = [];
  await page.route("**/*", async route => {
    const request = route.request();
    const { origin, pathname, search } = new URL(request.url());
    if (origin !== fixtureOrigin) return route.abort();
    if (pathname === "/fixture.js") return route.fulfill({ body: Buffer.from(fixtureScript), contentType: "application/javascript" });
    if (pathname === "/fixture.css") return route.fulfill({ body: Buffer.from(fixtureCss), contentType: "text/css" });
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
      return route.fulfill(firmApproved ? { json: { company: { id: firmId, name: "Synthetic Broker Firm", portal_type: "broker" }, is_admin: false } }
        : { status: 403, json: { detail: "Firm standing required" } });
    }
    if (pathname === `/partner-workspace/application-drafts/${draftId}/business-ein`) {
      return route.fulfill({ status: 403, json: { detail: "Document access required" } });
    }
    if (pathname === `/application-profiles/${profileId}/business-ein`) {
      return route.fulfill({ json: { ein: "123456789", conflict: false } });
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
  await page.goto(fixtureOrigin + "/broker/ai-underwriter-leads");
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
