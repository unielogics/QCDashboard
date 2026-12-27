import { expect, test } from "@playwright/test";
import { createRequire } from "node:module";
import path from "node:path";

// Render the real table and imported-owner review. No auth, network or vendor calls.
test("a saved product label never qualifies as an owner", async ({ page }) => {
  const root = process.cwd();
  const require = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(require.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const mocks: Record<string, string> = {
    "@/hooks/useApi": "export const useAuthedApi=()=>window.fixtureApi,useCurrentUser=()=>({data:{role:'super_admin'}}),useDevUser=()=>null;",
    "@/lib/consoleAuth": "export const isVisualQa=false,useConsoleAuth=()=>({});",
    "@/components/buckets/BucketFileReviewPanel": "export const BucketFileReviewPanel=()=>null;",
    "@/components/application/CreditPullLinkDrawer": "export const CreditPullLinkDrawer=()=>null;",
    "@/components/application/OwnerCreditReportDrawer": "export const OwnerCreditReportDrawer=()=>null;",
    "@/components/application/RequirementCreditEvidence": "export const RequirementCreditEvidence=()=>null;",
    "@/components/application/OwnerStatementsPanel": "export const OwnerStatementsPanel=()=>null;",
    "next/navigation": "export const usePathname=()=>location.pathname,useSearchParams=()=>new URLSearchParams(),useRouter=()=>({});",
  };
  const build = await esbuild.build({
    stdin: { resolveDir: root, loader: "tsx", contents: `
      import {createRoot} from "react-dom/client";
      import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
      import {ApplicationVerificationWorkspace} from "@/components/application/ApplicationVerificationWorkspace";
      let owner = { id:"owner-one", first_name:"UltraFlex", last_name:"applicant", full_name:"UltraFlex applicant", ownership_pct:100, email:"test@example.test", phone:"2025550144", credit_required:true, credit_contact_complete:true, backfill_needs_review:true, review_fingerprint:"a".repeat(64) };
      window.calls = [];
      window.fixtureApi = async (url, options={}) => {
        if (options.method) window.calls.push([url, JSON.parse(options.body)]);
        if (url.endsWith("/owners")) return [{ ...owner }];
        if (url.endsWith("/verification")) return {ownership_total:100, ready_for_step_2:true, ownership_blockers:[]};
        if (url.endsWith("/owners/owner-one") && options.method === "PATCH") {
          owner = { ...owner, ...JSON.parse(options.body), review_fingerprint:"b".repeat(64) };
          owner.full_name = owner.first_name + " " + owner.last_name;
          return owner;
        }
        if (url.endsWith("/owners/owner-one/review") && options.method === "POST") {
          owner = { ...owner, backfill_needs_review:false };
          return owner;
        }
        throw new Error("Unexpected call: " + url);
      };
      const client = new QueryClient({defaultOptions:{queries:{retry:false}}});
      createRoot(document.getElementById("root")).render(<QueryClientProvider client={client}><ApplicationVerificationWorkspace sourceKind="intake" sourceId="intake" resolvedProfileId="profile" mode="owners-credit" /></QueryClientProvider>);
    ` },
    bundle: true, write: false, platform: "browser", format: "iife", jsx: "automatic", outfile: "owner-fixture.js",
    alias: { "@": path.join(root, "src") }, loader: { ".module.css": "local-css" },
    define: { "process.env": JSON.stringify({ NODE_ENV: "development", NEXT_PUBLIC_API_URL: "https://owner.test" }) },
    plugins: [{ name: "mock-network", setup(build: {
      onResolve: (o: { filter: RegExp }, fn: (args: { path: string }) => unknown) => void;
      onLoad: (o: { filter: RegExp; namespace: string }, fn: (args: { path: string }) => unknown) => void;
    }) {
      build.onResolve({filter:/.*/}, args => args.path in mocks ? { path:args.path, namespace:"owner-test" } : undefined);
      build.onLoad({filter:/.*/,namespace:"owner-test"}, args => ({ contents:mocks[args.path], loader:"tsx", resolveDir:root }));
    }}],
  });
  await page.route("**/*", route => route.request().url() === "https://owner.test/"
    ? route.fulfill({contentType:"text/html",body:"<!doctype html><div id='root'></div>"}) : route.abort());
  await page.goto("https://owner.test/");
  await page.addScriptTag({ content: build.outputFiles.find((file: { path: string }) => file.path.endsWith(".js")).text });
  const calls = () => page.evaluate(() => (window as unknown as {calls: unknown[]}).calls);
  const proceed = page.getByRole("button",{ name:"Continue to evidence" });
  const first = page.getByLabel("Owner 1 first name");
  const last = page.getByLabel("Owner 1 last name");
  await expect(first).toHaveValue("");
  await expect(last).toHaveValue("");
  await expect(page.getByLabel("Owner 1 ownership percentage")).toHaveValue("100");
  await expect(page.getByLabel("Owner 1 personal email")).toHaveValue("test@example.test");
  await expect(page.getByText("Saved",{exact:true})).toHaveCount(0);
  await expect(page.locator(".ownership-meter")).toContainText("Pending review");
  await expect(page.locator(".ownership-meter.complete")).toHaveCount(0);
  await expect(page.getByText(/Ownership is ready/)).toHaveCount(0);
  await expect(proceed).toBeDisabled();
  await expect(page.getByText("Send missing authorizations")).toHaveCount(0);
  await page.getByRole("button",{name:"Review owner details"}).click();
  await expect(page.getByRole("button",{name:"Confirm owner details"})).toBeDisabled();
  await page.getByRole("button",{name:"Close",exact:true}).last().click();
  await first.fill("Ana María");
  await last.fill("applicant");
  await last.blur();
  await expect(last).toHaveAttribute("aria-invalid","true");
  expect(await calls()).toEqual([]);
  await last.fill("O’Neil");
  await last.blur();
  await expect(page.getByText("Review needed",{exact:true})).toBeVisible();
  await expect(proceed).toBeDisabled();
  await expect(page.getByRole("button",{name:"Send missing authorizations"})).toBeDisabled();
  expect(await calls()).toEqual([["/application-profiles/profile/owners/owner-one",{first_name:"Ana María",last_name:"O’Neil"}]]);
  await page.getByRole("button",{name:"Review owner details"}).click();
  await page.getByRole("textbox",{name:"Owner review reason"}).fill("Checked against synthetic ID");
  await page.getByRole("checkbox",{name:/I reviewed these owner details/}).check();
  await page.getByRole("button",{name:"Confirm owner details"}).click();
  await expect(proceed).toBeEnabled();
  await expect(page.locator(".ownership-meter.complete")).toContainText("Fully allocated");
  await expect(page.getByText(/Ownership is ready/)).toBeVisible();
  expect((await calls())[1]).toEqual(["/application-profiles/profile/owners/owner-one/review",{confirmed:true,expected_fingerprint:"b".repeat(64),reason:"Checked against synthetic ID"}]);
});
