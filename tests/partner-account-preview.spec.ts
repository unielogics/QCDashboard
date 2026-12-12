import { expect, test, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import path from "node:path";

const ORIGIN = "https://partner-preview.test";
let script: Uint8Array;
let css: Uint8Array;

test.beforeAll(async () => {
  const root = process.cwd();
  const require = createRequire(path.join(root, "package.json"));
  const viteRequire = createRequire(createRequire(require.resolve("vitest/package.json")).resolve("vite/package.json"));
  const esbuild = viteRequire("esbuild");
  const mocks: Record<string, string> = {
    "@/hooks/useApi": `export const useCurrentUser = () => ({
      data: window.actor, isPending: false, authReady: true, authScope: "sandbox-session"
    })`,
    "@/lib/consoleAuth": 'export const useConsoleAuth = () => ({isLoaded: true, isSignedIn: true})',
    "next/link": "export default function Link({ href, children, ...props }) { return <a href={href} {...props}>{children}</a>; }",
    "next/navigation": "export const useSearchParams = () => new URLSearchParams(location.search);",
  };
  const result = await esbuild.build({
    stdin: {
      resolveDir: root,
      loader: "tsx",
      contents: `
        import { createRoot } from "react-dom/client";
        import PartnerPreviewPage from "@/app/admin/partner-preview/page";
        import { ConsoleSwitcher } from "@/components/shell/ConsoleSwitcher";
        import "@/app/globals.css";
        import "@/app/app-extras.css";
        const root = createRoot(document.querySelector("#root"));
        root.render(location.pathname === "/" ?
          <ConsoleSwitcher current="funding" consoles={window.actor.consoles}
            role={window.actor.role} /> :
          <PartnerPreviewPage />);
      `,
    },
    outdir: "preview-fixture",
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
      name: "preview-fixture",
      setup(build: { onResolve: (options: { filter: RegExp }, callback: (args: { path: string }) => unknown) => void; onLoad: (options: { filter: RegExp; namespace: string }, callback: (args: { path: string }) => unknown) => void }) {
        build.onResolve({ filter: /.*/ }, args => args.path in mocks ? { path: args.path, namespace: "mock" } : undefined);
        build.onLoad({ filter: /.*/, namespace: "mock" }, args => ({ contents: mocks[args.path], loader: "tsx", resolveDir: root }));
      },
    }],
  });
  script = result.outputFiles.find((file: { path: string }) => file.path.endsWith(".js"))!.contents;
  css = result.outputFiles.find((file: { path: string }) => file.path.endsWith(".css"))!.contents;
});

async function showFixture(page: Page, pathname: string, role: string) {
  const consoles = [
    { key: "funding", label: "Funding", url: ORIGIN + "/" },
    { key: "field_desk", label: "Field Desk", url: "https://rep.qualifiedcommercial.com" },
    { key: "audit", label: "Audit", url: "https://audit.qualifiedcommercial.com" },
    { key: "capital", label: "Capital Partners", url: "https://capital.qualifiedcommercial.com" },
  ];
  const unexpectedRequests: string[] = [];
  await page.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.origin !== ORIGIN || !["/", "/admin/partner-preview", "/fixture.css", "/fixture.js", "/favicon.ico"].includes(url.pathname)) {
      unexpectedRequests.push(url.pathname);
      return route.abort();
    }
    if (url.pathname === "/fixture.js") return route.fulfill({ body: Buffer.from(script), contentType: "application/javascript" });
    if (url.pathname === "/fixture.css") return route.fulfill({ body: Buffer.from(css), contentType: "text/css" });
    if (url.pathname === "/favicon.ico") return route.fulfill({ status: 204 });
    return route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script>window.actor=${JSON.stringify({ role, consoles, account_status: "active" })};</script><script src="/fixture.js"></script>`,
    });
  });
  await page.goto(ORIGIN + pathname);
  return unexpectedRequests;
}

test("the consolidated menu opens and switches the two sample account views", async ({ page }, info) => {
  if (info.project.name === "compact-1280") await page.setViewportSize({ width: 1280, height: 950 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async (value: string) => sessionStorage.setItem("copied-ein", value) },
    });
  });
  const requests = await showFixture(page, "/", "super_admin");
  const switcher = page.getByRole("button", { name: "Switch view" });
  await switcher.click();
  const menu = page.getByRole("menu", { name: "Switch view" });
  await expect(menu.getByRole("menuitem", { name: "Field Desk" })).toHaveAttribute("href", "https://rep.qualifiedcommercial.com");
  await expect(menu.getByRole("menuitem", { name: "Audit" })).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "Capital Partners" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(switcher).toBeFocused();
  await switcher.click();
  await menu.getByRole("menuitem", { name: "CPA / tax preparer" }).click();
  await expect(page.getByRole("heading", { name: "My files" })).toBeVisible();
  await expect(page.getByText("Accountant portal", { exact: true })).toBeVisible();
  const brand = page.getByRole("link", { name: "Qualified Commercial Accountant portal" });
  await expect(brand.locator('svg[aria-label="Qualified Commercial"]')).toBeVisible();
  await expect(switcher).toHaveCount(0);
  await expect(page.getByRole("columnheader")).toHaveCount(6);
  await expect(page.getByText("00-0006789", { exact: true })).toBeVisible();

  const search = page.getByRole("searchbox", { name: "Search files" });
  await search.fill("does not exist");
  await expect(page.getByText(/No files match/)).toBeVisible();
  await search.clear();
  await page.getByRole("radio", { name: /^Draft/ }).check();
  await expect(page.getByRole("row")).toHaveCount(2);
  await page.getByRole("radio", { name: /^All/ }).check();
  if (info.project.name === "compact-1280" || info.project.name === "mobile-390") {
    await info.attach("My files preview", { body: await page.screenshot(), contentType: "image/png" });
  }
  await page.getByRole("button", { name: "Copy EIN for Harborline Supply Co., LLC" }).click();
  await expect(page.getByRole("button", { name: "EIN copied for Harborline Supply Co., LLC" })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("copied-ein"))).toBe("00-0006789");

  await page.getByRole("link", { name: "Return to admin" }).click();
  await switcher.click();
  await menu.getByRole("menuitem", { name: "Broker agency" }).click();
  await expect(page.getByText("Broker portal", { exact: true })).toBeVisible();
  await expect(switcher).toHaveCount(0);
  await page.getByRole("link", { name: "My payments", exact: true }).click();
  await expect(page.getByRole("heading", { name: "My payments", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "New file", exact: true })).toHaveCount(0);
  await page.getByRole("link", { name: "My files", exact: true }).click();
  await expect(page.getByRole("link", { name: "New file", exact: true })).toHaveCount(1);
  await page.getByRole("link", { name: "New file", exact: true }).click();
  await expect(page.getByRole("heading", { name: "New file", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Use sample authorization" }).click();
  await page.getByRole("button", { name: "Show sample Middesk match" }).click();
  await expect(page.getByText(/Suggested match for review/)).toBeVisible();
  await page.getByRole("button", { name: "Continue to documents" }).click();
  await page.getByRole("button", { name: "Load sample documents" }).click();
  await page.getByRole("button", { name: "Review sample file" }).click();
  await expect(page.getByRole("button", { name: "Submit to QC" })).toBeDisabled();
  await page.getByRole("link", { name: "Return to admin" }).click();
  await expect(page).toHaveURL(ORIGIN + "/");
  await expect(switcher).toBeVisible();
  expect(requests).toEqual([]);
});

test("a nonadmin keeps their console links and cannot open preview data directly", async ({ page }) => {
  const requests = await showFixture(page, "/", "loan_exec");
  await expect(page.getByRole("navigation", { name: "Consoles" }).getByRole("link", { name: "Field Desk" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Switch view" })).toHaveCount(0);
  await page.goto(ORIGIN + "/admin/partner-preview?account=broker&panel=payments");
  await expect(page.getByText("Account previews are available to administrators.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "My payments" })).toHaveCount(0);
  expect(requests).toEqual([]);
});

for (const role of ["dealer_partner", "professional_referral_partner"]) {
  test(`the ${role} role does not see a console or account switcher`, async ({ page }) => {
    const requests = await showFixture(page, "/", role);
    await expect(page.getByRole("navigation", { name: "Consoles" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Switch view" })).toHaveCount(0);
    expect(requests).toEqual([]);
  });
}
