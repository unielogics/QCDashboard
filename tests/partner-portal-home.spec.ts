import { expect, test, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import path from "node:path";

const origin = "https://partner-home.test";
const start = "/broker/applications/new";
const files = "/broker/ai-underwriter-leads";
const payments = "/broker/earnings";
const id = "00000000-0000-4000-8000-000000000001";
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
    export const useAuthedApi = () => async (path, options) => {
      const response = await fetch(path, options);
      if (!response.ok) throw new Error("Firm access denied");
      return response.json();
    };
    export const useContractStatus = (kind) => ({
      data: (kind === "referral_protection" && window.ownerPending)
        ? {required: true, owner_signing_required: true, can_sign_as_owner: false}
        : {required: kind === "platform_access" && window.platformPending === true}
    });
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
    "./TopBar": "export default function TopBar() {return null;}",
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
        import { PartnerWorkspaceNav } from "@/components/broker/workspace/PartnerWorkspaceNav";
        import "@/app/globals.css";
        const views = { "/agreement/partner-onboarding": "Agreement setup", "/broker/applications/new": "Start a funding file", "/broker/ai-underwriter-leads": "My files", "/broker/earnings": "My payments" };
        const view = views[location.pathname];
        const params = new URLSearchParams(location.search);
        const linkedFile = params.get("draft") || params.get("submitted");
        const query = new QueryClient({defaultOptions: {queries: {retry: false}}});
        createRoot(document.getElementById("root")).render(<QueryClientProvider client={query}>
          <AppShell>
            {view && <PartnerWorkspaceNav />}
            <h1>{view || "Funding home"}</h1>
            {linkedFile && <p>Direct file {linkedFile}</p>}
          </AppShell>
        </QueryClientProvider>);
      `,
    },
    bundle: true,
    platform: "browser",
    format: "iife",
    jsx: "automatic",
    outfile: "partner-home.js",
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

async function fixture(page: Page, { type, role, ownerPending = false, platformPending = false, classifiedType }: {
  type: "accountant" | "broker" | "denied";
  role: "broker" | "professional_referral_partner";
  ownerPending?: boolean;
  platformPending?: boolean;
  classifiedType?: "accountant" | "broker";
}) {
  const viewer = { id: "viewer", role, name: "Morgan McCall", email: "sample@example.test", account_status: "active", referral_partner_company_id: id, partner_portal_type: classifiedType };
  await page.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === "/partner-workspace/me") {
      return type === "denied"
        ? route.fulfill({ status: 403, json: { detail: "Firm access denied" } })
        : route.fulfill({ json: { company: { id, name: "Sample Accountants LLC", portal_type: type } } });
    }
    if (url.pathname === "/fixture.js") return route.fulfill({ body: Buffer.from(script), contentType: "application/javascript" });
    if (url.pathname === "/fixture.css") return route.fulfill({ body: Buffer.from(css), contentType: "text/css" });
    return route.fulfill({ contentType: "text/html", body: `<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script>window.viewer=${JSON.stringify(viewer)};window.ownerPending=${ownerPending};window.platformPending=${platformPending};</script><script src="/fixture.js"></script>` });
  });
}

for (const role of ["professional_referral_partner", "broker"] as const) {
  test(`authorized Accounting firm members with role ${role} land on the CPA start page`, async ({ page }) => {
    await fixture(page, { type: "accountant", role });
    await page.goto(origin + "/");
    await expect(page).toHaveURL(origin + start);
    await expect(page.getByRole("heading", { name: "Start a funding file" })).toBeVisible();
    const header = page.getByRole("banner");
    await expect(header.getByText("Welcome back, Morgan")).toBeVisible();
    await expect(header.getByText("Sample Accountants LLC")).toBeVisible();
    await expect(header.getByRole("img", { name: "Verified firm" })).toBeVisible();
    await expect(header.getByRole("link", { name: "New file", exact: true })).toHaveAttribute("href", start);
    await expect(page.getByLabel("Funding sidebar")).toHaveCount(0);
    await header.getByRole("link", { name: "My files", exact: true }).click();
    await expect(page).toHaveURL(origin + files);
    await header.getByRole("link", { name: "My payments", exact: true }).click();
    await expect(page).toHaveURL(origin + payments);
    await header.getByRole("link", { name: "Qualified Commercial Accountant portal" }).click();
    await expect(page).toHaveURL(origin + start);
    await page.goto(origin + start + "?draft=" + id);
    await expect(page.getByText("Direct file " + id)).toBeVisible();
    await expect(page).toHaveURL(origin + start + "?draft=" + id);
    await page.goto(origin + files + "?submitted=" + id);
    await expect(page.getByText("Direct file " + id)).toBeVisible();
    await expect(page).toHaveURL(origin + files + "?submitted=" + id);
  });
}

test("broker firm and unauthorized linked broker keep their existing destinations", async ({ page }) => {
  await fixture(page, { type: "broker", role: "professional_referral_partner" });
  await page.goto(origin + "/");
  await expect(page).toHaveURL(origin + files);
  await expect(page.getByText("Broker portal")).toBeVisible();
  await expect(page.getByRole("img", { name: "Verified firm" })).toHaveCount(0);

  await page.unroute("**/*");
  await fixture(page, { type: "denied", role: "broker" });
  await page.goto(origin + "/");
  await expect(page.getByRole("heading", { name: "Funding home" })).toBeVisible();
  await expect(page.getByLabel("Funding sidebar")).toBeVisible();
  await expect(page).toHaveURL(origin + "/");
});

test("pending CPA owner enrollment still blocks the portal", async ({ page }) => {
  await fixture(page, { type: "denied", role: "broker", ownerPending: true });
  await page.goto(origin + "/");
  await expect(page.getByRole("heading", { name: "Referral Protection Agreement required" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Review company agreement" })).toHaveCount(0);
  await expect(page).toHaveURL(origin + "/");
});


test("an invited classified partner is sent to agreement setup before the firm is ready", async ({ page }) => {
  await fixture(page, { type: "denied", role: "professional_referral_partner", classifiedType: "accountant", platformPending: true });
  await page.goto(origin + "/");
  await expect(page).toHaveURL(origin + "/agreement/partner-onboarding");
  await expect(page.getByRole("heading", { name: "Agreement setup" })).toBeVisible();
  await expect(page.getByLabel("Funding sidebar")).toHaveCount(0);
});
