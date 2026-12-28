import { expect, test, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import path from "node:path";

const origin = "https://funding.example.test";
const audit = "https://audit.example.test";
let script: Uint8Array;
let css: Uint8Array;

test.beforeAll(async () => {
  const root = process.cwd();
  const require = createRequire(path.join(root, "package.json"));
  const viteRequire = createRequire(createRequire(require.resolve("vitest/package.json")).resolve("vite/package.json"));
  const esbuild = viteRequire("esbuild");
  const api = `
    export const useCurrentUser = () => ({
      data: window.viewer, isLoading: false, authReady: true, authScope: "fixture:session"
    });
    export const useAITasks = () => ({data: []});
    export const useAuthedApi = () => async () => { throw new Error("Unexpected staff query"); };
    export const useContractStatus = () => ({data: {required: false}});
  `;
  const mocks: Record<string, string> = {
    "@/hooks/useApi": api,
    "./useApi": api,
    "next/link": "export default function Link({href, children, ...props}) {return <a href={href} {...props}>{children}</a>;}",
    "next/navigation": `
      const router = {replace: url => location.replace(url)};
      export const useRouter = () => router;
      export const usePathname = () => location.pathname;
    `,
    "@/lib/consoleAuth": "export const useConsoleAuth = () => ({isLoaded: true, isSignedIn: true});",
    "@/hooks/useRecordPendingConsent": "export const useRecordPendingConsent = () => {};",
    "@/hooks/useRecordPendingSignupAttribution": "export const useRecordPendingSignupAttribution = () => {};",
    "@/lib/liveInvalidation": "export const useLiveInvalidation = () => {};",
    "@/components/MfaBanner": "export default function MfaBanner() {return null;}",
    "./Sidebar": 'export function Sidebar() {return <aside aria-label="Funding sidebar" />;}',
    "./MobileBottomNav": "export function MobileBottomNav() {return null;}",
    "./NotificationCenter": 'export function NotificationCenter() {return <button>Alerts</button>;}',
    "@/hooks/usePartnerRead": "export const usePartnerFirmWorkspace = () => ({ checking: false });",
    "./AIRail": "export default function AIRail() {return null;}",
    "./GlobalSearch": "export default function GlobalSearch() {return null;}",
    "@/components/broker/PlatformAccessGate": "export function PlatformAccessGate() {return null;}",
    "@/components/shell/PhoneRequiredGate": "export function PhoneRequiredGate() {return null;} export const phoneGateSkipped = () => false;",
    "@/components/shell/AcknowledgmentGate": "export function AcknowledgmentGate() {return null;}",
    "@/components/shell/ConsoleAccessNotice": "export function ConsoleAccessNotice() {return null;}",
    "@/components/application/CapitalReadinessClaimGate": "export function CapitalReadinessClaimGate() {return null;}",
  };
  const result = await esbuild.build({
    stdin: {
      resolveDir: root,
      loader: "tsx",
      contents: `
        import { createRoot } from "react-dom/client";
        import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
        import AppShell from "@/components/shell/AppShell";
        import "@/app/globals.css";
        import "@/app/app-extras.css";
        const query = new QueryClient({defaultOptions: {queries: {retry: false}}});
        createRoot(document.getElementById("root")).render(<QueryClientProvider client={query}>
          <AppShell><h1>Funding workspace</h1></AppShell>
        </QueryClientProvider>);
      `,
    },
    bundle: true,
    platform: "browser",
    format: "iife",
    jsx: "automatic",
    outfile: "client-workspaces.js",
    write: false,
    alias: { "@": path.join(root, "src") },
    define: { "process.env": JSON.stringify({ NODE_ENV: "development" }) },
    loader: { ".module.css": "local-css", ".woff2": "dataurl", ".svg": "dataurl" },
    plugins: [{ name: "fixture-auth", setup(build: any) {
      build.onResolve({ filter: /.*/ }, ({ path: name }: { path: string }) => name in mocks ? { path: name, namespace: "fixture" } : undefined);
      build.onLoad({ filter: /.*/, namespace: "fixture" }, ({ path: name }: { path: string }) => ({ contents: mocks[name], resolveDir: root, loader: "tsx" }));
    } }],
  });
  script = result.outputFiles.find((file: { path: string }) => file.path.endsWith(".js")).contents;
  css = result.outputFiles.find((file: { path: string }) => file.path.endsWith(".css")).contents;
});

async function fixture(page: Page, access: "dual" | "funding" | "audit" = "dual", locale = "en") {
  const viewer = {
    id: "viewer", role: access === "audit" ? "dealer" : "client", name: "Alex Test", ui_locale: locale,
    account_status: "active", can_access_funding: access !== "audit", can_access_audit: access !== "funding",
    account_types: access === "dual" ? ["funding", "audit"] : [access],
    consoles: [
      ...(access === "audit" ? [] : [{ key: "funding", label: "Funding", url: origin }]),
      ...(access === "funding" ? [] : [{ key: "audit", label: "Audit", url: audit }]),
    ],
  };
  await page.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.origin === audit) return route.fulfill({ contentType: "text/html", body: "<h1>Audit landing</h1>" });
    if (url.origin !== origin) return route.abort();
    if (url.pathname === "/fixture.js") return route.fulfill({ body: Buffer.from(script), contentType: "application/javascript" });
    if (url.pathname === "/fixture.css") return route.fulfill({ body: Buffer.from(css), contentType: "text/css" });
    return route.fulfill({ contentType: "text/html", body: `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script>window.viewer=${JSON.stringify(viewer)};</script><script src="/fixture.js"></script>` });
  });
}

test("clients with both products start in Audit and keep explicit loan and application destinations", async ({ page }) => {
  await fixture(page);
  await page.goto(origin + "/");
  await expect(page).toHaveURL(audit + "/");
  await page.goto(origin + "/pipeline");
  const trigger = page.getByRole("button", { name: "Switch workspace" });
  await expect(trigger).toContainText("Loan files");
  await trigger.click();
  await expect(page.getByRole("menuitem", { name: "Loan files" })).toBeDisabled();
  await page.getByRole("menuitem", { name: "My applications & banking" }).click();
  await expect(page).toHaveURL(origin + "/client/dealer-intakes");
  await trigger.click();
  await page.getByRole("menuitem", { name: "Start a new application" }).click();
  await expect(page).toHaveURL(origin + "/client/apply");
  await trigger.click();
  await page.getByRole("menuitem", { name: "Capital OS" }).click();
  await expect(page).toHaveURL(audit + "/");
});

test("single product accounts stay within their grants", async ({ page }) => {
  await fixture(page, "funding");
  await page.goto(origin + "/");
  await page.getByRole("button", { name: "Switch workspace" }).click();
  await expect(page.getByRole("menuitem", { name: "Start a new application" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Capital OS" })).toHaveCount(0);
  await fixture(page, "audit");
  await page.goto(origin + "/client/apply");
  await expect(page).toHaveURL(audit + "/");
});

test("the Spanish client menu fits a small screen and supports the keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await fixture(page, "dual", "es");
  await page.goto(origin + "/?workspace=loans");
  const trigger = page.getByRole("button", { name: "Cambiar de espacio de trabajo" });
  await expect(trigger).toBeInViewport({ ratio: 1 });
  await trigger.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Capital OS" })).toBeFocused();
  await page.keyboard.press("End");
  const start = page.getByRole("menuitem", { name: "Iniciar una nueva solicitud" });
  await expect(start).toBeFocused();
  await expect(start).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
});
