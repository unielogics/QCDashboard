import { expect, test, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import path from "node:path";

const origin = "https://agreement-fixture.test";
const rootPath = "/agreement";
const publicPath = rootPath + "/referral-protection";
const ownerPath = publicPath + "/owner";
const publicApi = "/contracts/referral-protection";
const publicRender = "/contracts/referral_protection/render";
const ownerApi = publicApi + "/owner";
const preview = {
  document_version: "2026-test",
  fields: [],
  document: { title: "Synthetic referral protection agreement", preamble: ["Synthetic terms for browser testing."], sections: [] },
};
const ownerContext = {
  company_id: "synthetic-company",
  company_name: "Synthetic Accounting LLC",
  signer_name: "Sample Owner",
  signer_email: "owner@example.test",
  signer_title: "Managing Member",
  company_entity_type: "Limited liability company",
  company_state_of_formation: "New Jersey",
  company_principal_address: "10 Synthetic Ave, Newark NJ 07102",
  signed_at: null,
  contract_number: null,
  certificate_download_url: null,
  document_version: preview.document_version,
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
      import { useMutation, useQuery } from "@tanstack/react-query";
      import { ApiError } from "@/lib/api";
      function call(route, options) {
        return fetch("/api/v1" + route, options).then(async response => {
          const body = await response.json();
          if (!response.ok) throw new ApiError(response.status, body.detail);
          return body;
        });
      }
      export const useAuthedApi = () => call;
      export const useCurrentUser = () => ({
        data: window.actor, isPending: false, isError: false,
        authScope: window.actor ? "fixture-session" : null, authReady: Boolean(window.actor),
      });
      export const useContractPreview = contract => useQuery({queryKey: ["preview", contract],
        queryFn: () => call("/contracts/" + contract + "/preview")});
      export const useRenderContract = () => useMutation({mutationFn: ({ contractType, fieldValues }) =>
        call("/contracts/" + contractType + "/render", {method: "POST", body: JSON.stringify({field_values: fieldValues})})});
      export const useSignReferralProtection = () => useMutation({mutationFn: body =>
        call("/contracts/referral-protection/sign", {method: "POST", body: JSON.stringify(body)})});
      export const useCreateMutualNdaSession = () => useMutation({mutationFn: () => Promise.resolve({})});
      export const useSignMutualNda = () => useMutation({mutationFn: () => Promise.resolve({})});
    `,
    "@/components/property/GoogleAddressInput": `
      export const formatAddressParts = parts => parts.full || [parts.street, parts.city, parts.state, parts.zip].filter(Boolean).join(" ");
      export function AddressInput({ label, value, onChange }) {
        return label === "Notice address" ? <div>
          <label>Notice street<input value={value?.street || ""} onChange={event => onChange({...value, street: event.target.value})} /></label>
          <label>Notice city<input value={value?.city || ""} onChange={event => onChange({...value, city: event.target.value})} /></label>
        </div> : <label>{label}<input value={value?.full || ""} onChange={event => onChange({full: event.target.value})} /></label>;
      }
    `,
    "@/lib/consoleAuth": "export const useConsoleAuth = () => ({isLoaded:true,isSignedIn:Boolean(window.actor)});",
    "@clerk/nextjs": "export const SignInButton = ({ children }) => children;",
    "next/link": "export default function Link({ href, children, ...props }) { return <a href={href} {...props}>{children}</a>; }",
  };
  const result = await esbuild.build({
    stdin: {
      resolveDir: root,
      loader: "tsx",
      contents: `
        import { createRoot } from "react-dom/client";
        import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
        import Agreements from "@/app/agreement/page";
        import PublicReferralProtection from "@/app/agreement/referral-protection/page";
        import OwnerReferralProtection from "@/app/agreement/referral-protection/owner/page";
        import MutualNda from "@/app/agreement/mutual-nda-non-circumvention/page";
        import "@/app/globals.css";
        import "@/app/app-extras.css";
        const locationPath = location.pathname;
        const page = locationPath.endsWith("/owner") ? <OwnerReferralProtection />
          : locationPath.endsWith("/referral-protection") ? <PublicReferralProtection />
          : locationPath.endsWith("non-circumvention") ? <MutualNda /> : <Agreements />;
        createRoot(document.querySelector("#root")).render(
          <QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}>{page}</QueryClientProvider>
        );
      `,
    },
    outdir: "agreement-fixture",
    bundle: true,
    write: false,
    platform: "browser",
    format: "iife",
    jsx: "automatic",
    alias: { "@": path.join(root, "src") },
    loader: { ".module.css": "local-css", ".woff2": "dataurl" },
    define: { "process.env": JSON.stringify({ NODE_ENV: "production", NEXT_PUBLIC_APP_URL: origin }), "process.env.NODE_ENV": '"production"' },
    logLevel: "silent",
    plugins: [{
      name: "agreement-fixtures",
      setup(build: { onResolve: (options: { filter: RegExp }, callback: (args: { path: string }) => unknown) => void; onLoad: (options: { filter: RegExp; namespace: string }, callback: (args: { path: string }) => unknown) => void }) {
        build.onResolve({ filter: /.*/ }, args => args.path in mocks ? { path: args.path, namespace: "mock" } : undefined);
        build.onLoad({ filter: /.*/, namespace: "mock" }, args => ({ contents: mocks[args.path], loader: "tsx", resolveDir: root }));
      },
    }],
  });
  script = result.outputFiles.find((file: { path: string }) => file.path.endsWith(".js"))!.contents;
  css = result.outputFiles.find((file: { path: string }) => file.path.endsWith(".css"))!.contents;
});

async function openFixture(
  page: Page,
  url: string,
  account: "owner" | "signed-owner" | "staff" | "signed-out",
  delays: { render?: Promise<void>; sign?: Promise<void> } = {},
) {
  const calls: Array<{ route: string; method: string; body: Record<string, unknown> | null }> = [];
  await page.route("**/*", async route => {
    const request = route.request();
    const address = new URL(request.url());
    if (address.origin !== origin) return route.abort();
    if (address.pathname === "/fixture.js") return route.fulfill({ body: Buffer.from(script), contentType: "application/javascript" });
    if (address.pathname === "/fixture.css") return route.fulfill({ body: Buffer.from(css), contentType: "text/css" });
    if (address.pathname === "/favicon.ico") return route.fulfill({ status: 204 });
    if (address.pathname.startsWith("/agreement")) {
      const actor = account === "signed-out" ? null : {
        id: account, role: "dealer_partner", referral_partner_company_id: ownerContext.company_id,
        referral_partner_company_admin: account !== "staff",
      };
      return route.fulfill({
        contentType: "text/html",
        body: `<!doctype html><meta name=viewport content="width=device-width"><link rel=stylesheet href="/fixture.css"><div id=root></div><script>window.actor=${JSON.stringify(actor)}</script><script src="/fixture.js"></script>`,
      });
    }
    const apiPath = address.pathname.replace("/api/v1", "");
    const body = request.postDataJSON() as Record<string, unknown> | null;
    calls.push({ route: apiPath, method: request.method(), body });
    if (apiPath.endsWith("/preview")) return route.fulfill({ json: preview });
    if (apiPath === ownerApi + "/context") {
      if (account === "staff") return route.fulfill({ status: 403, json: { detail: "Firm owner required" } });
      if (account === "signed-owner") return route.fulfill({ json: {
        ...ownerContext, signed_at: "2026-12-12T12:00:00Z", contract_number: "AG-EXISTING-1",
        certificate_download_url: "/fixtures/signed-agreement.pdf",
      } });
      return route.fulfill({ json: ownerContext });
    }
    if (apiPath === publicRender) {
      await delays.render;
      const fields = body?.field_values as { referral_partner_legal_name?: string } | undefined;
      return route.fulfill({ json: {
        ...preview, document: { ...preview.document, title: "Agreement for " + fields?.referral_partner_legal_name },
      } });
    }
    if (apiPath === publicApi + "/sign") {
      await delays.sign;
      return route.fulfill({ json: {
        id: "synthetic-agreement", contract_number: "AG-PUBLIC-1", signed_at: "2026-12-12T12:00:00Z",
        email_delivery_status: "sent", certificate_download_url: null,
      } });
    }
    if (apiPath === ownerApi + "/render") {
      return route.fulfill({ json: { ...preview, document_hash: "synthetic-render-hash" } });
    }
    if (apiPath === ownerApi + "/sign") {
      return route.fulfill({ json: {
        id: "synthetic-agreement", contract_number: "AG-OWNER-1", signed_at: "2026-12-12T12:00:00Z",
        email_delivery_status: "sent", certificate_download_url: null,
      } });
    }
    return route.abort();
  });
  await page.goto(origin + url);
  return calls;
}

test("public agreement directory retains both signing links and provides an owner sign-in entry", async ({ page }, info) => {
  const calls = await openFixture(page, rootPath, "signed-out");
  await expect(page.getByRole("heading", { name: "Fill and sign an agreement" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Mutual Nondisclosure/ })).toHaveAttribute("href", rootPath + "/mutual-nda-non-circumvention");
  await expect(page.getByRole("link", { name: /Strategic Referral/ })).toHaveAttribute("href", publicPath);
  const screenshotDir = process.env.QC_AGREEMENT_SCREENSHOT_DIR;
  if (screenshotDir) await page.screenshot({
    path: path.join(screenshotDir, `agreement-${info.project.name}.png`),
    fullPage: true,
  });
  await page.getByRole("link", { name: /Mutual Nondisclosure/ }).click();
  await expect(page.getByRole("heading", { name: "Mutual NDA & Non-Circumvention" })).toBeVisible();
  await page.getByRole("link", { name: /Qualified Commercial Agreement portal/ }).click();
  await page.getByRole("link", { name: /Strategic Referral/ }).click();
  await expect(page.getByRole("heading", { name: "Referral Protection Agreement" })).toBeVisible();
  await page.getByRole("link", { name: "Open the firm owner agreement" }).click();
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
  expect(calls.filter(call => call.route.startsWith(ownerApi))).toEqual([]);
});

test("signed-in ordinary firm staff cannot access owner context and signing form", async ({ page }) => {
  const calls = await openFixture(page, ownerPath, "staff");
  await expect(page.getByRole("heading", { name: "Firm owner access required" })).toBeVisible();
  await expect(page.getByLabel("Referral partner legal name")).toHaveCount(0);
  expect(calls).toEqual([{ route: ownerApi + "/context", method: "GET", body: null }]);
});

test("an already-signed firm owner gets a receipt and no signing form", async ({ page }) => {
  const calls = await openFixture(page, ownerPath, "signed-owner");
  await expect(page.getByRole("heading", { name: "Agreement signed" })).toBeVisible();
  await expect(page.getByText("AG-EXISTING-1", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Download signed PDF" })).toHaveAttribute("href", "/fixtures/signed-agreement.pdf");
  await expect(page.getByRole("button", { name: "Sign and complete agreement" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Continue to My files" })).toHaveAttribute("href", origin + "/broker/ai-underwriter-leads");
  expect(calls).toEqual([{ route: ownerApi + "/context", method: "GET", body: null }]);
});

test("the approved firm owner reviews the locked company and signs the exact rendered version", async ({ page }) => {
  const calls = await openFixture(page, ownerPath, "owner");
  const legalName = page.getByLabel("Referral partner legal name");
  const signerName = page.getByLabel("Full legal name", { exact: true });
  await expect(legalName).toHaveValue(ownerContext.company_name);
  await expect(legalName).not.toBeEditable();
  await expect(signerName).toHaveValue(ownerContext.signer_name);
  await expect(signerName).not.toBeEditable();
  await page.getByLabel("Notice street").fill("10 Synthetic Ave");
  await page.getByLabel("Notice city").fill("Newark");
  await page.getByLabel("No Schedule A relationships to disclose").check();
  await page.getByRole("button", { name: "Review populated agreement" }).click();

  await expect(page.getByRole("heading", { name: preview.document.title })).toBeVisible();
  const typedName = page.getByLabel("Type your full legal name");
  await expect(typedName).toHaveValue("");
  await typedName.fill(ownerContext.signer_name);
  const submit = page.getByRole("button", { name: "Sign and complete agreement" });
  await expect(submit).toBeDisabled();
  await affirmSignature(page);
  await expect(submit).toBeEnabled();
  await submit.click();
  await expect(page.getByRole("heading", { name: "Agreement signed" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Continue to My files" })).toHaveAttribute("href", origin + "/broker/ai-underwriter-leads");

  const render = calls.find(call => call.route === ownerApi + "/render");
  const sign = calls.find(call => call.route === ownerApi + "/sign");
  expect(sign?.body).toMatchObject({
    typed_name: ownerContext.signer_name, esign_consent: true,
    field_values: render?.body?.field_values,
    document_version: preview.document_version, document_hash: "synthetic-render-hash",
  });
  expect(sign?.body?.signature_data_url).toMatch(/^data:image\/png;base64,/);
  expect(sign?.body).not.toHaveProperty("company_name");
  expect(sign?.body).not.toHaveProperty("signer_email");
  expect(calls.filter(call => call.method === "POST").map(call => call.route)).toEqual([ownerApi + "/render", ownerApi + "/sign"]);
});

async function affirmSignature(page: Page) {
  await page.getByText("End of agreement", { exact: true }).scrollIntoViewIfNeeded();
  const canvas = page.getByLabel("Draw your legally binding signature");
  await canvas.scrollIntoViewIfNeeded();
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + 15, box.y + 15);
  await page.mouse.down();
  await page.mouse.move(box.x + 90, box.y + 41, { steps: 8 });
  await page.mouse.up();
  await page.getByLabel(/I consent to electronic records and signatures/).check();
}

test("public agreement signs only the fields and recipient sent for review", async ({ page }) => {
  let releaseRender!: () => void;
  let releaseSign!: () => void;
  const render = new Promise<void>(resolve => { releaseRender = resolve; });
  const sign = new Promise<void>(resolve => { releaseSign = resolve; });
  const calls = await openFixture(page, publicPath, "signed-out", { render, sign });
  await page.getByLabel("Referral partner legal name").fill("Original Brokerage LLC");
  await page.getByLabel("Entity type").selectOption("Limited liability company");
  await page.getByLabel("State of formation").fill("New Jersey");
  await page.getByLabel("Principal place of business").fill("10 Synthetic Ave");
  await page.getByLabel("Attention").fill("Original Officer");
  await page.getByLabel("Notice email").fill("original@example.test");
  await page.getByLabel("Notice street").fill("10 Synthetic Ave");
  await page.getByLabel("Notice city").fill("Newark");
  await page.getByLabel("Full legal name", { exact: true }).fill("Original Officer");
  await page.getByLabel("Title", { exact: true }).fill("Managing Member");
  await page.getByLabel("No Schedule A relationships to disclose").check();
  await page.getByRole("button", { name: "Review populated agreement" }).click();
  await expect.poll(() => calls.find(call => call.route === publicRender)?.body).toBeTruthy();

  await page.getByLabel("Referral partner legal name").fill("Changed Brokerage LLC");
  await page.getByLabel("Notice email").fill("changed@example.test");
  await page.getByLabel("Full legal name", { exact: true }).fill("Changed Officer");
  releaseRender();

  await expect(page.getByRole("heading", { name: "Agreement for Original Brokerage LLC" })).toBeVisible();
  await expect(page.getByLabel("Type your full legal name")).toHaveValue("Original Officer");
  await affirmSignature(page);
  const submit = page.getByRole("button", { name: "Sign and complete agreement" });
  await expect(submit).toBeEnabled();
  await submit.click();
  await expect(page.getByRole("button", { name: "Edit details" })).toBeDisabled();
  await expect.poll(() => calls.find(call => call.route === publicApi + "/sign")?.body).toMatchObject({
    typed_name: "Original Officer",
    company_name: "Original Brokerage LLC",
    signer_email: "original@example.test",
    field_values: calls.find(call => call.route === publicRender)?.body?.field_values,
  });
  releaseSign();
  await expect(page.getByRole("heading", { name: "Agreement signed" })).toBeVisible();
  await expect(page.getByText("original@example.test", { exact: true })).toBeVisible();
  await expect(page.getByText("changed@example.test", { exact: true })).toHaveCount(0);
});
