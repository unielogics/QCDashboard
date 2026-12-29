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
    async function request(path) {
      if (!path.startsWith("/loan-portal/")) throw new Error("Unexpected staff query");
      const response = await fetch("/api/v1" + path);
      if (!response.ok) throw new Error("Portal unavailable");
      return response.json();
    }
    export const useAuthedApi = () => request;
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
        import LoanPortalPage from "@/app/loan-portal/page";
        import { CustomerLoanMessages } from "@/components/loan-portal/CustomerLoanMessages";
        import "@/app/globals.css";
        import "@/app/app-extras.css";
        const query = new QueryClient({defaultOptions: {queries: {retry: false}}});
        createRoot(document.getElementById("root")).render(<QueryClientProvider client={query}>
          <AppShell>
            {location.pathname === "/loan-portal" ? <LoanPortalPage /> :
              location.pathname === "/messages" ? <CustomerLoanMessages userId="viewer" funding={window.viewer.can_access_funding}>
                Application inbox
              </CustomerLoanMessages> : <h1>Funding workspace</h1>}
          </AppShell>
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
    external: ["node:*", "@napi-rs/canvas"],
    plugins: [{ name: "fixture-auth", setup(build: any) {
      build.onResolve({ filter: /.*/ }, ({ path: name }: { path: string }) => name in mocks ? { path: name, namespace: "fixture" } : undefined);
      build.onLoad({ filter: /.*/, namespace: "fixture" }, ({ path: name }: { path: string }) => ({ contents: mocks[name], resolveDir: root, loader: "tsx" }));
    } }],
  });
  script = result.outputFiles.find((file: { path: string }) => file.path.endsWith(".js")).contents;
  css = result.outputFiles.find((file: { path: string }) => file.path.endsWith(".css")).contents;
});

async function fixture(page: Page, access: "dual" | "funding" | "audit" | "loans" | "audit-loans" | "all" = "dual", locale = "en", role?: string) {
  const funding = ["dual", "funding", "all"].includes(access);
  const hasAudit = ["dual", "audit", "audit-loans", "all"].includes(access);
  const loans = ["loans", "audit-loans", "all"].includes(access);
  const viewer = {
    id: "viewer", role: role ?? (hasAudit && !funding ? "dealer" : "client"), name: "Alex Test", ui_locale: locale,
    account_status: "active", can_access_funding: funding, can_access_audit: hasAudit,
    can_access_loans: loans, loan_portal_enabled: loans,
    account_types: [...(funding ? ["funding"] : []), ...(hasAudit ? ["audit"] : []), ...(loans ? ["loans"] : [])],
    consoles: [
      ...(funding || loans ? [{ key: "funding", label: "Funding", url: origin }] : []),
      ...(hasAudit ? [{ key: "audit", label: "Audit", url: audit }] : []),
    ],
  };
  await page.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.origin === audit) return route.fulfill({ contentType: "text/html", body: "<h1>Audit landing</h1>" });
    if (url.origin !== origin) return route.abort();
    if (url.pathname === "/fixture.js") return route.fulfill({ body: Buffer.from(script), contentType: "application/javascript" });
    if (url.pathname === "/fixture.css") return route.fulfill({ body: Buffer.from(css), contentType: "text/css" });
    if (url.pathname.startsWith("/api/v1/loan-portal/")) {
      expect(loans).toBe(true);
      const loan = { id: "171cf821-67ff-4d15-a922-ca43bd41777e", business_name: "Service Test", closing_reference: "QC-75" };
      const resource = url.pathname.slice("/api/v1/loan-portal/".length);
      if (resource === "loans") return route.fulfill({json:{items:[loan]}});
      if (resource === "loans/" + loan.id) return route.fulfill({json:{
        ...loan, as_of:"2027-01-05", closed_on:"2026-12-01", maturity_date:"2027-01-05",
        outstanding_principal_cents:70000, remaining_scheduled_cents:75000,
        next_due_on:"2027-01-05",next_due_cents:75000,amount_due_cents:77500,outstanding_fee_cents:2500,
        past_due_cents:0,interest_only:false,can_report:true,
        installments:[{id:"i1",sequence:1,due_date:"2027-01-05",amount_cents:75000,paid_cents:0,remaining_cents:75000,status:"upcoming"}],
        reports:[],history:[],documents:[],preferences:{email:false,sms:false},support:{phone:null,email:null},
      }});
      if (resource === "loans/" + loan.id + "/preview") return route.fulfill({json:{
        applied_cents:77500,extra_cents:0,next_due_on:null,next_due_cents:0,outstanding_principal_cents:0,
        maturity_date:null,final_payment_cents:0,note:null,
      }});
      if (resource === "messages") return route.fulfill({json:{items:[{...loan,unread_count:0}]}});
      if (resource === "loans/" + loan.id + "/messages") return route.fulfill({json:{items:[]}});
      throw Error("Unexpected portal request " + resource);
    }
    return route.fulfill({ contentType: "text/html", body: `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script>window.viewer=${JSON.stringify(viewer)};</script><script src="/fixture.js"></script>` });
  });
}

test("multi-console staff can switch from the Funding header at phone and desktop widths", async ({ page }) => {
  await fixture(page, "dual", "en", "loan_exec");
  await page.goto(origin + "/pipeline");
  const trigger = page.getByRole("button", { name: "Switch view" });
  await expect(trigger).toBeInViewport();
  await expect(trigger).toHaveAccessibleDescription("Funding");
  await trigger.click();
  const menu = page.getByRole("menu", { name: "Switch view" });
  await expect(menu).toBeInViewport({ ratio: 1 });
  await expect(menu.getByRole("menuitem", { name: "Funding" })).toBeDisabled();
  await expect(menu.getByRole("menuitem", { name: "Audit" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(audit + "/");
});

test("single-console staff have no redundant switcher", async ({ page }) => {
  await fixture(page, "funding", "en", "regional_manager");
  await page.goto(origin + "/pipeline");
  await expect(page.getByRole("button", { name: "Alerts" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Switch view" })).toHaveCount(0);
});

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

test("Loans-only enters servicing and support without Funding menus or routes", async ({ page }) => {
  await fixture(page, "loans");
  await page.goto(origin + "/");
  await expect(page).toHaveURL(origin + "/loan-portal");
  await page.getByRole("button", { name: "Switch workspace" }).click();
  await expect(page.getByRole("menuitem", { name: "Loans", exact: true })).toBeDisabled();
  await expect(page.getByRole("menuitem", { name: "Start a new application" })).toHaveCount(0);
  await expect(page.getByRole("menuitem", { name: "Loan files" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Switch to Obsidian theme" })).toHaveCount(0);
  await page.goto(origin + "/pipeline");
  await expect(page).toHaveURL(origin + "/loan-portal");
  await expect(page.getByRole("heading", {name:"Loan overview"})).toBeVisible();
  await expect(page.getByText("Unpaid fees")).toBeVisible();
  await expect(page.getByText("$775.00")).toBeVisible();
  await page.getByRole("button", { name: "Pay now" }).click();
  await expect(page.getByLabel("Amount sent")).toHaveValue("775.00");
  await expect(page.getByRole("button", { name: "Submit payment report" })).toBeDisabled();
  await page.getByRole("button", {name:"Cancel"}).click();
  const support = origin + "/messages?loan=171cf821-67ff-4d15-a922-ca43bd41777e";
  await page.getByRole("link", {name:"Message the servicing team"}).click();
  await expect(page.getByRole("heading", {name:"Loan support"})).toBeVisible();
  await expect(page.getByRole("button", { name: "Applications", exact: true })).toHaveCount(0);
  await expect(page).toHaveURL(support);
});

test("Audit plus Loans keeps Audit primary and permits a servicing deep link", async ({ page }) => {
  await fixture(page, "audit-loans");
  await page.goto(origin + "/");
  await expect(page).toHaveURL(audit + "/");
  await page.goto(origin + "/loan-portal");
  await page.getByRole("button", { name: "Switch workspace" }).click();
  await expect(page.getByRole("menuitem", { name: "Capital OS" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Loans", exact: true })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Start a new application" })).toHaveCount(0);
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
