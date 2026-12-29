import { expect, test, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import path from "node:path";

const origin = "https://admin-partner-workspace.test";
const workspacePath = "/admin/partner-workspace";
const accountant = "64170c63-2843-4d60-ab77-17d0195aae51";
const pendingAccountant = "a1b09b35-c09d-4fd0-af0a-63645f14a4c1";
const agency = "26be1783-0e9e-47e0-ad32-8f60d748d2b1";
const directory = "/partner-workspace/admin/companies?portal_type=";
let script: Uint8Array;
let css: Uint8Array;

test.beforeAll(async () => {
  const root = process.cwd();
  const require = createRequire(path.join(root, "package.json"));
  const viteRequire = createRequire(createRequire(require.resolve("vitest/package.json")).resolve("vite/package.json"));
  const esbuild = viteRequire("esbuild");
  const mocks: Record<string, string> = {
    "@/hooks/useApi": `
      export const useCurrentUser = () => ({data: window.actor, isPending: false, authReady: true, authScope: "staff-session"});
      export const useAuthedApi = () => async (path, options) => {
        const response = await fetch(path, options);
        if (!response.ok) throw new Error("Firm lookup denied");
        return response.json();
      };
    `,
    "@/lib/consoleAuth": "export const useConsoleAuth = () => ({isLoaded: true, isSignedIn: true})",
    "next/link": "export default function Link({ href, children, ...props }) { return <a href={href} {...props}>{children}</a>; }",
    "next/navigation": `
      const router = {push: url => location.assign(url)};
      export const useRouter = () => router;
      export const useSearchParams = () => new URLSearchParams(location.search);
      export const redirect = url => { location.replace(url); };
    `,
    "@/components/broker/workspace/AdminPartnerWorkspacePanel": `
      const labels = {new: "Start a funding file", files: "My files", payments: "My payments"};
      export function AdminPartnerWorkspacePanel({panel, firm}) {
        return <main data-firm={firm.id}><h1>{labels[panel]}</h1></main>;
      }
    `,
  };
  const result = await esbuild.build({
    stdin: {
      resolveDir: root,
      loader: "tsx",
      contents: `
        import { createRoot } from "react-dom/client";
        import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
        import AdminPartnerWorkspace from "@/app/admin/partner-workspace/page";
        import FormerPartnerPreview from "@/app/admin/partner-preview/page";
        import { ConsoleSwitcher } from "@/components/shell/ConsoleSwitcher";
        import "@/app/globals.css";
        import "@/app/app-extras.css";
        const query = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const component = location.pathname === "/" ?
          <ConsoleSwitcher current="funding" consoles={window.actor.consoles} role={window.actor.role} /> :
          location.pathname === "/admin/partner-preview" ?
            <FormerPartnerPreview searchParams={Object.fromEntries(new URLSearchParams(location.search))} /> :
            <AdminPartnerWorkspace />;
        createRoot(document.getElementById("root")).render(<QueryClientProvider client={query}>
          {component}
        </QueryClientProvider>);
      `,
    },
    bundle: true,
    platform: "browser",
    format: "iife",
    jsx: "automatic",
    write: false,
    outfile: "fixture.js",
    alias: { "@": path.join(root, "src") },
    loader: { ".module.css": "local-css", ".woff2": "dataurl", ".svg": "dataurl" },
    define: { "process.env": JSON.stringify({ NODE_ENV: "development" }) },
    plugins: [{ name: "navigation-fixtures", setup(build: any) {
      build.onResolve({ filter: /.*/ }, ({ path: name }: { path: string }) =>
        name in mocks ? { path: name, namespace: "fixture" } : undefined);
      build.onLoad({ filter: /.*/, namespace: "fixture" }, ({ path: name }: { path: string }) =>
        ({ contents: mocks[name], loader: "tsx", resolveDir: root }));
    } }],
  });
  script = result.outputFiles.find((file: { path: string }) => file.path.endsWith(".js")).contents;
  css = result.outputFiles.find((file: { path: string }) => file.path.endsWith(".css")).contents;
});

async function open(page: Page, href: string, options: { role?: string; empty?: boolean; error?: boolean; suspended?: boolean } = {}) {
  const { role = "super_admin", empty = false, error = false, suspended = false } = options;
  const calls: string[] = [];
  const actor = {
    id: "fixture-admin", role, name: "Jordan Smith", email: "jordan@example.test",
    account_status: suspended ? "suspended" : "active",
    consoles: [
      { key: "funding", label: "Funding", url: "/" },
      { key: "field_desk", label: "Field Desk", url: "https://rep.qualifiedcommercial.com" },
    ],
  };
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === "/fixture.js") return route.fulfill({ body: Buffer.from(script), contentType: "application/javascript" });
    if (url.pathname === "/fixture.css") return route.fulfill({ body: Buffer.from(css), contentType: "text/css" });
    if (url.pathname === "/favicon.ico") return route.fulfill({ status: 204 });
    if (url.pathname.startsWith("/partner-workspace/")) {
      const requested = url.pathname + url.search;
      calls.push(requested);
      if (error) return route.fulfill({ status: 503, json: { detail: "Unavailable" } });
      if (empty) return route.fulfill({ json: { items: [] } });
      if (requested === directory + "accountant") return route.fulfill({ json: { items: [
        { id: accountant, name: "Clearwater Tax Partners", portal_type: "accountant", can_start: true, verified: true },
        { id: pendingAccountant, name: "Aspen Advisors", portal_type: "accountant", can_start: false, verified: false },
      ] } });
      if (requested === directory + "broker") return route.fulfill({ json: { items: [
        { id: agency, name: "Beacon Financial Agency", portal_type: "broker", can_start: true, verified: true },
      ] } });
      return route.abort();
    }
    if (!["/", workspacePath, "/admin/partner-preview"].includes(url.pathname)) return route.abort();
    return route.fulfill({ contentType: "text/html", body: `<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script>window.actor=${JSON.stringify(actor)};</script><script src="/fixture.js"></script>` });
  });
  await page.goto(origin + href);
  return calls;
}

test("Super Admin selects a real CPA firm and can change portals or return to Funding", async ({ page }) => {
  const calls = await open(page, "/");
  const switcher = page.getByRole("button", { name: "Switch view" });
  await switcher.click();
  const accountMenu = page.getByRole("menu", { name: "Switch view" });
  await expect(accountMenu.getByRole("menuitem", { name: "Field Desk" })).toHaveAttribute("href", "https://rep.qualifiedcommercial.com");
  await page.keyboard.press("Escape");
  await expect(switcher).toBeFocused();
  await switcher.click();
  await accountMenu.getByRole("menuitem", { name: "CPA / tax preparer" }).click();
  await expect(page).toHaveURL(origin + workspacePath + "?account=cpa");
  await expect(page.getByRole("heading", { name: "Choose a firm" })).toBeVisible();
  const picker = page.getByLabel("Firm", { exact: true });
  await expect(picker.getByRole("option")).toHaveCount(3);
  await expect(page.getByRole("button", { name: "Open workspace" })).toBeDisabled();
  await picker.selectOption(accountant);
  await page.getByRole("button", { name: "Open workspace" }).click();
  await expect(page.getByRole("heading", { name: "Start a funding file" })).toBeVisible();
  const masthead = page.getByRole("banner");
  await expect(masthead.getByText("Welcome back, Jordan")).toBeVisible();
  await expect(masthead.getByText("Clearwater Tax Partners")).toBeVisible();
  await expect(masthead.getByText("Super Admin view")).toBeVisible();
  await expect(masthead.getByRole("img", { name: "Verified firm" })).toBeVisible();
  await expect(page.getByRole("link", { name: "New file", exact: true })).toHaveCount(1);
  await expect(page.getByText(/sample data/i)).toHaveCount(0);
  await expect(page.getByRole("main")).toHaveAttribute("data-firm", accountant);
  await masthead.getByRole("link", { name: "My files", exact: true }).click();
  await expect(page.getByRole("heading", { name: "My files" })).toBeVisible();
  await masthead.getByRole("link", { name: "My payments", exact: true }).click();
  await expect(page.getByRole("heading", { name: "My payments" })).toBeVisible();
  await masthead.getByRole("link", { name: "Qualified Commercial Accountant portal" }).click();
  await expect(page.getByRole("heading", { name: "Start a funding file" })).toBeVisible();

  await masthead.getByRole("link", { name: "Change firm" }).click();
  await page.getByRole("navigation", { name: "Partner account type" }).getByRole("link", { name: "Broker agency" }).click();
  await picker.selectOption(agency);
  await page.getByRole("button", { name: "Open workspace" }).click();
  await expect(page.getByRole("heading", { name: "My files" })).toBeVisible();
  await expect(masthead.getByText("Beacon Financial Agency")).toBeVisible();
  await expect(masthead.getByText("Clearwater Tax Partners")).toHaveCount(0);
  await expect(page.getByRole("main")).toHaveAttribute("data-firm", agency);
  await masthead.getByRole("link", { name: "Return to admin" }).click();
  await expect(page).toHaveURL(origin + "/");
  expect(new Set(calls)).toEqual(new Set([directory + "accountant", directory + "broker"]));
});

test("a firm without current standing opens its account without verified or new-file controls", async ({ page }) => {
  await open(page, workspacePath + "?account=cpa&firm=" + pendingAccountant);
  await expect(page.getByRole("main")).toHaveAttribute("data-firm", pendingAccountant);
  await expect(page.getByRole("heading", { name: "Start a funding file" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Verified firm" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "New file" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "My files" })).toBeVisible();
});

test("legacy links open the matching firm selector and cross-type firm links cannot open a panel", async ({ page }) => {
  const calls = await open(page, "/admin/partner-preview?account=broker&panel=payments");
  await expect(page).toHaveURL(origin + workspacePath + "?account=broker&panel=payments");
  await expect(page.getByRole("heading", { name: "Choose a firm" })).toBeVisible();
  await page.getByLabel("Firm", { exact: true }).selectOption(agency);
  await page.getByRole("button", { name: "Open workspace" }).click();
  await expect(page.getByRole("heading", { name: "My payments" })).toBeVisible();
  await page.goto(origin + workspacePath + "?account=cpa&firm=" + agency);
  await expect(page.getByText("This firm is unavailable in the selected account type.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Start a funding file" })).toHaveCount(0);
  expect(calls).toContain(directory + "accountant");
});

test("loan executives cannot load firm data from the Super Admin workspace", async ({ page }) => {
  const calls = await open(page, "/", { role: "loan_exec" });
  const switcher = page.getByRole("button", { name: "Switch view" });
  await expect(switcher).toHaveText("Funding");
  await switcher.press("ArrowDown");
  const menu = page.getByRole("menu", { name: "Switch view" });
  await expect(menu.getByRole("menuitem", { name: "Funding" })).toHaveAttribute("aria-current", "page");
  await expect(menu.getByRole("menuitem", { name: "Field Desk" })).toBeFocused();
  await expect(menu.getByRole("group", { name: "Partner accounts" })).toHaveCount(0);
  await expect(menu.getByRole("menuitem")).toHaveCount(2);
  await page.keyboard.press("Escape");
  await expect(switcher).toBeFocused();
  await page.goto(origin + workspacePath + "?account=broker&firm=" + agency);
  await expect(page.getByText("The partner workspace is available to Super Admins.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "My files" })).toHaveCount(0);
  expect(calls).toEqual([]);
});

test("an empty firm directory gives an explicit empty state", async ({ page }) => {
  await open(page, workspacePath + "?account=cpa", { empty: true });
  await expect(page.getByText("No firms are available for this account type.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Return to admin" })).toBeVisible();
});

test("a directory failure does not open a firm workspace", async ({ page }) => {
  const calls = await open(page, workspacePath + "?account=cpa&firm=" + accountant, { error: true });
  await expect(page.getByRole("alert")).toHaveText("Could not load firms. Check your access and try again.");
  await expect(page.getByRole("link", { name: "New file" })).toHaveCount(0);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect.poll(() => calls.length).toBe(2);
});
