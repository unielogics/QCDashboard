import { expect, test, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import path from "node:path";

const origin = "https://firm-onboarding.test";
const onboarding = "/agreement/partner-onboarding";
const statusApi = "/contracts/partner-onboarding/status";
const ownerRoute = "/agreement/referral-protection/owner";
const ownerApi = "/contracts/referral-protection/owner";
const publicPreviewApi = "/contracts/referral_protection/preview";
const platformStatusApi = "/contracts/platform_access/status";
const platformSignApi = "/contracts/platform-access/sign";
const intake = "/broker/applications/new";
const files = "/broker/ai-underwriter-leads";
const companyId = "a1000000-0000-4000-8000-000000000001";
const firmName = "Synthetic Accounting Firm";
const firmOwner = "Sample Firm Owner";
const preview = {
  document_version: "2026-test",
  document_hash: "synthetic-owner-render",
  fields: [],
  document: { title: "Synthetic company agreement", preamble: ["Synthetic terms for browser testing."], sections: [] },
};

let script: Uint8Array;
let css: Uint8Array;

test.beforeAll(async () => {
  const root = process.cwd();
  const require = createRequire(path.join(root, "package.json"));
  const viteRequire = createRequire(createRequire(require.resolve("vitest/package.json")).resolve("vite/package.json"));
  const esbuild = viteRequire("esbuild");
  const mocks: Record<string, string> = {
    "@/hooks/useApi": `
      import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
      import { ApiError } from "@/lib/api";
      const call = async (route, options) => {
        const response = await fetch("/api/v1" + route, options);
        const body = await response.json();
        if (!response.ok) throw new ApiError(response.status, body.detail);
        return body;
      };
      export const useAuthedApi = () => call;
      export const useContractPreview = type => useQuery({ queryKey: ["contract-preview", type], queryFn: () => call("/contracts/" + type + "/preview") });
      export const useContractStatus = type => useQuery({ queryKey: ["contract-status", type], queryFn: () => call("/contracts/" + type + "/status") });
      export const useSignPlatformAccess = () => {
        const client = useQueryClient();
        return useMutation({ mutationFn: body => call("/contracts/platform-access/sign", { method: "POST", body: JSON.stringify(body) }),
          onSuccess: () => { void client.invalidateQueries({ queryKey: ["contract-status"] }); } });
      };
      export const useCurrentUser = () => ({
        data: window.actor, isLoading: false, isPending: false, authReady: true,
        authScope: "synthetic-onboarding:" + window.actor.id,
      });`,
    "@/components/property/GoogleAddressInput": `
      export const formatAddressParts = parts => parts.full || [parts.street, parts.city, parts.state, parts.zip].filter(Boolean).join(" ");
      export function AddressInput({ label, value, onChange }) {
        return label === "Notice address" ? <div>
          <label>Notice street<input value={value?.street || ""} onChange={event => onChange({...value, street: event.target.value})} /></label>
          <label>Notice city<input value={value?.city || ""} onChange={event => onChange({...value, city: event.target.value})} /></label>
        </div> : <label>{label}<input value={value?.full || ""} onChange={event => onChange({full: event.target.value})} /></label>;
      }`,
    "@/components/shell/AcknowledgmentGate": "export const AcknowledgmentGate = () => null;",
    "@/components/shell/PhoneRequiredGate": "export const PhoneRequiredGate = () => null;",
    "@/lib/consoleAuth": "export const useConsoleAuth = () => ({isLoaded:true,isSignedIn:true});",
    "@clerk/nextjs": "export const SignInButton = ({ children }) => children;",
    "next/link": "export default function Link({ href, children, ...props }) { return <a href={href} {...props}>{children}</a>; }",
    "next/navigation": `
      export const useSearchParams = () => new URLSearchParams(location.search);
      export const usePathname = () => location.pathname;
      export const useRouter = () => ({push: url => location.assign(url), replace: url => location.replace(url)});`,
  };
  const result = await esbuild.build({
    stdin: { resolveDir: root, loader: "tsx", contents: `
      import { createRoot } from "react-dom/client";
      import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
      import PartnerOnboarding from "@/app/agreement/partner-onboarding/page";
      import OwnerAgreement from "@/app/agreement/referral-protection/owner/page";
      import "@/app/globals.css";
      import "@/app/app-extras.css";
      const views = {
        ${JSON.stringify(onboarding)}: <PartnerOnboarding />,
        ${JSON.stringify(ownerRoute)}: <OwnerAgreement />,
        ${JSON.stringify(intake)}: <h1>CPA workspace destination</h1>,
        ${JSON.stringify(files)}: <h1>Broker workspace destination</h1>,
      };
      createRoot(document.querySelector("#root")).render(
        <QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}>{views[location.pathname]}</QueryClientProvider>
      );` },
    outdir: "partner-onboarding-fixture", bundle: true, write: false, platform: "browser", format: "iife", jsx: "automatic",
    logLevel: "silent", alias: { "@": path.join(root, "src") },
    loader: { ".module.css": "local-css", ".woff2": "dataurl" },
    define: { "process.env": JSON.stringify({ NODE_ENV: "production", NEXT_PUBLIC_APP_URL: origin }), "process.env.NODE_ENV": '"production"' },
    plugins: [{
      name: "partner-onboarding-fixture",
      setup(build: { onResolve: (options: { filter: RegExp }, callback: (args: { path: string }) => unknown) => void; onLoad: (options: { filter: RegExp; namespace: string }, callback: (args: { path: string }) => unknown) => void }) {
        build.onResolve({ filter: /.*/ }, args => args.path in mocks ? { path: args.path, namespace: "mock" } : undefined);
        build.onLoad({ filter: /.*/, namespace: "mock" }, args => ({ contents: mocks[args.path], loader: "tsx", resolveDir: root }));
      },
    }],
  });
  script = result.outputFiles.find((file: { path: string }) => file.path.endsWith(".js")).contents;
  css = result.outputFiles.find((file: { path: string }) => file.path.endsWith(".css")).contents;
});

type FixtureOptions = { portalType?: "accountant" | "broker"; memberKind?: "owner" | "staff"; firmSigned?: boolean; platformSigned?: boolean };
type Call = { route: string; method: string; body: Record<string, unknown> | null };

async function fixture(page: Page, { portalType = "accountant", memberKind = "owner", firmSigned = false, platformSigned = true }: FixtureOptions = {}) {
  const calls: Call[] = [];
  const unexpected: string[] = [];
  const errors: string[] = [];
  const role = portalType === "broker" ? "broker" : memberKind === "owner" ? "dealer_partner" : "professional_referral_partner";
  const actor = {
    id: "synthetic-" + memberKind, role, account_status: "active", name: memberKind === "owner" ? firmOwner : "Synthetic Staff",
    needs_acknowledgment: false, needs_phone: false, partner_portal_type: portalType,
    referral_partner_company_id: companyId, referral_partner_company_admin: memberKind === "owner",
  };
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", async route => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    const reject = () => {
      unexpected.push(method + " " + url.pathname);
      return route.abort();
    };
    if (url.origin !== origin) return reject();
    if (url.pathname === "/fixture.js") return route.fulfill({ body: Buffer.from(script), contentType: "application/javascript" });
    if (url.pathname === "/fixture.css") return route.fulfill({ body: Buffer.from(css), contentType: "text/css" });
    if (url.pathname === "/favicon.ico") return route.fulfill({ status: 204 });
    if ([onboarding, ownerRoute, intake, files].includes(url.pathname)) return route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script>window.actor=${JSON.stringify(actor)};</script><script src="/fixture.js"></script>`,
    });
    if (!url.pathname.startsWith("/api/v1/")) return reject();
    const apiPath = url.pathname.slice("/api/v1".length);
    const body = request.postDataJSON() as Record<string, unknown> | null;
    calls.push({ route: apiPath, method, body });
    if (method === "GET" && apiPath === statusApi) return route.fulfill({ json: {
      firm_name: portalType === "broker" ? "Synthetic Broker Agency" : firmName, portal_type: portalType,
      member_kind: memberKind, platform_signed: platformSigned, firm_signed: firmSigned, workspace_ready: platformSigned && firmSigned,
    } });
    if (method === "GET" && apiPath === publicPreviewApi) return route.fulfill({ json: preview });
    if (method === "GET" && apiPath === platformStatusApi) return route.fulfill({ json: {
      required: !platformSigned, signed_at: platformSigned ? "2026-12-14T12:00:00Z" : null,
      document_version: preview.document_version, document: { ...preview.document, title: "Synthetic platform agreement" },
    } });
    if (method === "POST" && apiPath === platformSignApi) {
      platformSigned = true;
      return route.fulfill({ json: { id: "synthetic-platform-agreement", signed_at: "2026-12-14T12:00:00Z" } });
    }
    if (method === "GET" && apiPath === ownerApi + "/context" && memberKind === "owner") return route.fulfill({ json: {
      company_id: companyId, company_name: firmName, signer_name: firmOwner, signer_email: "owner@example.test", signer_title: "Managing Member",
      portal_type: portalType, platform_access_signed: platformSigned,
      company_entity_type: "Limited liability company", company_state_of_formation: "New Jersey", company_principal_address: "10 Synthetic Ave, Newark NJ 07102",
      signed_at: firmSigned ? "2026-12-14T12:00:00Z" : null, contract_number: firmSigned ? "AG-FIXTURE-1" : null,
      certificate_download_url: null, document_version: preview.document_version,
    } });
    if (method === "POST" && memberKind === "owner" && apiPath === ownerApi + "/render") return route.fulfill({ json: preview });
    if (method === "POST" && memberKind === "owner" && apiPath === ownerApi + "/sign") {
      if (body?.document_hash !== preview.document_hash || body.document_version !== preview.document_version) return reject();
      firmSigned = true;
      return route.fulfill({ json: {
        id: "synthetic-agreement", contract_number: "AG-FIXTURE-1", signed_at: "2026-12-14T12:00:00Z",
        email_delivery_status: "sent", certificate_download_url: null,
      } });
    }
    return reject();
  });
  await page.goto(origin + onboarding);
  return { calls, unexpected, errors };
}

async function drawSignature(page: Page, label = "Draw your legally binding signature") {
  const canvas = page.getByLabel(label, { exact: true });
  // Center the canvas so the mobile signing dock cannot cover the first point.
  await canvas.evaluate(element => element.scrollIntoView({ block: "center", behavior: "instant" }));
  await canvas.hover({ position: { x: 24, y: 28 } });
  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.down();
  await page.mouse.move(box!.x + 92, box!.y + 54, { steps: 8 });
  await page.mouse.up();
}

test("a pending CPA owner reaches the exact signed-in ceremony and then the CPA workspace", async ({ page }) => {
  const { calls, unexpected, errors } = await fixture(page);
  await expect(page.getByRole("heading", { name: "Finish setting up your firm account" })).toBeVisible();
  await expect(page.getByText("Platform Access Agreement", { exact: true })).toBeVisible();
  await expect(page.getByText("Referral Protection Agreement", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Start a funding file" })).toHaveCount(0);
  expect(calls).toEqual([{ route: statusApi, method: "GET", body: null }]);

  await page.getByRole("link", { name: "Review company agreement", exact: true }).click();
  await expect(page).toHaveURL(origin + ownerRoute);
  const firm = page.getByLabel("Referral partner legal name");
  await expect(firm).toHaveValue(firmName);
  await expect(firm).not.toBeEditable();
  await page.getByLabel("Notice street").fill("10 Synthetic Ave");
  await page.getByLabel("Notice city").fill("Newark");
  await page.getByLabel("No Schedule A relationships to disclose").check();
  await page.getByRole("button", { name: "Review populated agreement" }).click();
  await expect(page.getByRole("heading", { name: preview.document.title })).toBeVisible();
  await page.getByLabel("Type your full legal name").fill(firmOwner);
  const end = page.getByText("End of agreement", { exact: true });
  await end.evaluate(element => element.scrollIntoView({ block: "center", behavior: "instant" }));
  await expect(page.getByRole("button", { name: "Agreement reviewed", exact: true })).toHaveClass("ready");
  await drawSignature(page);
  await expect(page.getByRole("button", { name: "Signature captured", exact: true })).toHaveClass("ready");
  await page.getByLabel(/I consent to electronic records and signatures/).check();
  const submit = page.getByRole("button", { name: "Sign and complete agreement" });
  await expect(submit).toBeEnabled();
  await submit.click();
  await expect(page.getByRole("heading", { name: "Agreement signed" })).toBeVisible();
  const writeRoutes = calls.filter(call => call.method === "POST");
  expect(writeRoutes.map(call => call.route)).toEqual([ownerApi + "/render", ownerApi + "/sign"]);
  expect(writeRoutes[1].body).toMatchObject({
    typed_name: firmOwner, esign_consent: true, document_version: preview.document_version, document_hash: preview.document_hash,
  });
  expect(writeRoutes[1].body?.signature_data_url).toMatch(/^data:image\/png;base64,/);

  await page.getByRole("link", { name: "Start a funding file", exact: true }).click();
  await expect(page).toHaveURL(origin + intake);
  await expect(page.getByRole("heading", { name: "CPA workspace destination" })).toBeVisible();
  await page.goto(origin + onboarding);
  await expect(page.getByRole("link", { name: "Start a funding file", exact: true })).toHaveAttribute("href", origin + intake);
  expect(unexpected).toEqual([]);
  expect(errors).toEqual([]);
});

test("staff waiting on their firm's signature have no owner ceremony or workspace action", async ({ page }) => {
  const { calls, unexpected, errors } = await fixture(page, { memberKind: "staff" });
  await expect(page.getByText("Your approved firm owner must sign the company agreement.", { exact: false })).toBeVisible();
  await expect(page.getByRole("link", { name: "Review company agreement" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Start a funding file" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Open My files" })).toHaveCount(0);
  expect(calls).toEqual([{ route: statusApi, method: "GET", body: null }]);
  expect(unexpected).toEqual([]);
  expect(errors).toEqual([]);
});

test("a ready broker agency account opens its My files workspace", async ({ page }) => {
  const { calls, unexpected, errors } = await fixture(page, { portalType: "broker", firmSigned: true });
  await expect(page.getByRole("link", { name: "Start a funding file" })).toHaveCount(0);
  await page.getByRole("link", { name: "Open My files", exact: true }).click();
  await expect(page).toHaveURL(origin + files);
  await expect(page.getByRole("heading", { name: "Broker workspace destination" })).toBeVisible();
  expect(calls).toEqual([{ route: statusApi, method: "GET", body: null }]);
  expect(unexpected).toEqual([]);
  expect(errors).toEqual([]);
});

test("an existing broker signs only their missing individual agreement before opening My files", async ({ page }) => {
  const { calls, unexpected, errors } = await fixture(page, { portalType: "broker", firmSigned: true, platformSigned: false });
  await page.getByRole("button", { name: "Review your Platform Access Agreement", exact: true }).click();
  await expect(page.getByText("Synthetic platform agreement", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open My files" })).toHaveCount(0);
  expect(calls.filter(call => call.method === "POST")).toEqual([]);
  await page.getByLabel("Type your full legal name").fill(firmOwner);
  await drawSignature(page, "Draw your signature");
  await page.getByLabel(/I consent to use electronic records and signatures/).check();
  await page.getByRole("button", { name: "Sign & continue", exact: true }).click();

  const proceed = page.getByRole("link", { name: "Open My files", exact: true });
  await expect(proceed).toHaveAttribute("href", origin + files);
  const writes = calls.filter(call => call.method === "POST");
  expect(writes.map(call => call.route)).toEqual([platformSignApi]);
  expect(writes[0].body).toMatchObject({ typed_name: firmOwner, esign_consent: true });
  expect(writes[0].body?.signature_data_url).toMatch(/^data:image\/png;base64,/);
  await proceed.click();
  await expect(page).toHaveURL(origin + files);
  expect(unexpected).toEqual([]);
  expect(errors).toEqual([]);
});
