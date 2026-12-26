import { expect, test, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { UltraFlexBankPolicy, UltraFlexStaffCase } from "../src/lib/ultraflexStaff";

const ORIGIN = "https://ultraflex-staff.test";
let script: Buffer, css: Buffer;
test.beforeAll(async () => {
  const root = process.cwd(), require = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(require.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const directory = await mkdtemp(path.join(os.tmpdir(), "qc-ultraflex-staff-"));
  await esbuild.build({
    stdin: { resolveDir: root, loader: "tsx", contents: `import React from'react';import{createRoot}from'react-dom/client';import{UltraFlexCaseReview}from'@/components/file/UltraFlexCaseReview';import{UltraFlexDraftProgress}from'@/components/file/UltraFlexDraftProgress';import{UltraFlexBankScreenSettings}from'@/components/settings/UltraFlexBankScreenSettings';import{ConfirmationProvider}from'@/components/design-system/ConfirmationProvider';import{api}from'@/lib/api';
      const query=new URLSearchParams(location.search);const call=(p,o={})=>api(p,{...o,authToken:'synthetic-staff',retryDelaysMs:[]});const dirty=()=>{};
      const progress = { stage: 'banking', last_saved_at: '2026-12-12T15:00:00Z', email_verified: true, sms_verified: false, annual_revenue: '900000', use_of_funds: ['purchase_inventory'], guide_source: 'application_checklist', completion_pct: 40, completed_steps: ['contact','business','verification','pin'] };
      let content = <UltraFlexCaseReview profileId="synthetic-profile" />;
      if (query.get('view') === 'settings') content = <UltraFlexBankScreenSettings call={call} onDirtyChange={dirty} />;
      if (query.get('view') === 'draft') content = <UltraFlexDraftProgress profileId="synthetic-draft-profile" progress={progress} contact={{ email:'example@example.test', phone:'(202) 555-0136' }} canSend={query.get('role') === 'super_admin'} />;
      createRoot(document.getElementById('root')).render(<ConfirmationProvider><main style={{maxWidth:800,padding:20}}>{content}</main></ConfirmationProvider>);` },
    outfile: path.join(directory, "app.js"), bundle: true, platform: "browser", format: "iife", jsx: "automatic", nodePaths: [path.join(root, "node_modules")], alias: { "@": path.join(root, "src") },
    define: { "process.env": JSON.stringify({ NODE_ENV: "development", NEXT_PUBLIC_API_URL: ORIGIN }) }, loader: { ".module.css": "local-css" }, logLevel: "silent",
    plugins: [{ name: "synthetic-identity", setup(build: { onResolve: (o: { filter: RegExp }, cb: (a: { path: string }) => unknown) => void; onLoad: (o: { filter: RegExp; namespace: string }, cb: () => unknown) => void }) {
      build.onResolve({ filter: /^@\/(hooks\/useApi|lib\/consoleAuth)$/ }, args => ({ path: args.path, namespace: "fixture" }));
      build.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({ contents: `import{api}from'@/lib/api';const call=(p,o={})=>api(p,{...o,authToken:'synthetic-staff',retryDelaysMs:[]});export const useAuthedApi=()=>call;export const useCurrentUser=()=>({authReady:true,authScope:'synthetic',data:{role:new URLSearchParams(location.search).get('role')||'super_admin'}});export const useConsoleAuth=()=>({getToken:async()=> 'synthetic-staff'});`, loader: "tsx", resolveDir: root }));
    } }],
  });
  [script, css] = await Promise.all([readFile(path.join(directory, "app.js")), readFile(path.join(directory, "app.css"))]);
});

const policy = (): UltraFlexBankPolicy => ({ version: 2, bank: { schema_version: 2, min_qualifying_deposits: "30000", min_qualifying_deposit_count: 4, min_true_adb: "3000", required_periods: 3, max_active_mcas: 1, max_latest_period_age_days: 45 }, clear_miss_action: "enhanced" });
const caseRecord = (): UltraFlexStaffCase => ({ status: "manual_review", bank_outcome: "review_needed", can_record_decision: false, can_release: true, evidence_files: [{ id: "staff-proof", name: "Synthetic Quidity decision.pdf" }], result: null, target_at: "2026-12-14T16:00:00Z", overdue: false,
  bank_evidence: { policy_version: 2, policy: policy(), checked_at: "2026-12-12T15:00:00Z", assessment: { status: "manual", selected_account_key: "bank:1234", active_mca_count: null, reasons: ["Active MCA position is not verified."], account_choices: [{ key: "bank:1234", label: "Example Bank ••1234" }], periods: [{ period_start: "2026-11-01", period_end: "2026-11-30", qualifying_deposits: "35000", qualifying_deposit_count: 5, true_adb: null }], checks: [{ key: "adb", status: "manual", reason: "True average daily balance is missing.", evidence: [{ file_id: "statement-proof", document_version: 2, analysis_version: 3 }] }] } } });

async function fixture(page: Page, opts: { view?: string; role?: string; missing?: boolean; canDecision?: boolean; noFiles?: boolean; loseResponse?: boolean; policyConflict?: boolean } = {}) {
  const calls: Array<{ method: string; path: string; body: unknown }> = [], errors: string[] = [];
  const state = { record: caseRecord(), policy: policy(), loseResponse: opts.loseResponse ?? false, policyConflict: opts.policyConflict ?? false };
  if (opts.canDecision) { state.record.can_release = false; state.record.can_record_decision = true; state.record.status = "submitted"; }
  if (opts.noFiles) state.record.evidence_files = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", async route => {
    const request = route.request(), url = new URL(request.url());
    const json = (body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (url.origin !== ORIGIN) return route.abort("blockedbyclient");
    if (url.pathname === "/app.js") return route.fulfill({ contentType: "text/javascript", body: script });
    if (url.pathname === "/app.css") return route.fulfill({ contentType: "text/css", body: css });
    if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body: '<html><head><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/app.css"><style>:root{--line:#ddd;--surface:#fff;--muted:#667085;--text:#111827}body{margin:0;font-family:Arial}button,input,select,textarea{font:inherit;min-height:36px}.lbl{display:block;font-size:12px}fieldset{border:0}button{cursor:pointer}button:disabled{opacity:.5}.callout{padding:12px;background:#f0f4fa}.drawer-backdrop{background:#0004}.drawer{background:white}.sp{flex:1}.fldgrid{display:grid;gap:12px}</style></head><body><div id="root"></div><script src="/app.js"></script></body></html>' });
    const method = request.method(), body = method === "GET" ? null : request.postDataJSON(); calls.push({ method, path: url.pathname, body });
    if (url.pathname.endsWith("/ultraflex-bank-screen")) {
      if (method === "GET") return json(state.policy);
      if (state.policyConflict) { state.policyConflict = false; state.policy.version++; return json({ detail: "Policy changed" }, 409); }
      state.policy = { ...(body as UltraFlexBankPolicy), version: state.policy.version + 1 }; return json(state.policy);
    }
    if (opts.missing) return json({ detail: "No staged case" }, 404);
    if (url.pathname.endsWith("/resume-email") && method === "POST") return json({ sent: true });
    if (method === "GET") return json(state.record);
    if (url.pathname.endsWith("/release")) { state.record.can_release = false; state.record.status = "queued"; }
    if (url.pathname.endsWith("/decision")) { state.record.can_record_decision = false; state.record.result = body as UltraFlexStaffCase["result"]; state.record.status = (body as { decision: string }).decision; }
    if (state.loseResponse) { state.loseResponse = false; return json({ detail: "Connection interrupted" }, 503); }
    return json({ status: state.record.status, result: state.record.result });
  });
  await page.goto(`${ORIGIN}/?view=${opts.view || "case"}&role=${opts.role || "super_admin"}`);
  return { calls, errors, state };
}

test("draft progress shows saved status and sends one resume email for that file", async ({ page }) => {
  const f = await fixture(page, { view: "draft" });
  const progress = page.getByRole("region", { name: "UltraFlex application progress" });
  await expect(progress.getByRole("progressbar", { name: "UltraFlex application completion" })).toHaveAttribute("aria-valuenow", "40");
  await expect(progress.getByText("Guide · Application checklist")).toBeVisible();
  await expect(progress.getByText("example@example.test")).toBeVisible();
  await expect(progress.getByText("(202) 555-0136")).toBeVisible();
  await progress.getByText("Application checklist · 4 of 10 saved").click();
  await expect(progress.getByRole("listitem")).toHaveCount(10);
  await expect(progress.getByText(/Three original bank PDFs/)).toBeVisible();
  await expect(progress.getByText(/Application submitted/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expect(progress.getByText(/Bank statements · Last saved/)).toBeVisible();
  await expect(progress.getByText("Estimated annual revenue · $900,000", { exact: true })).toBeVisible();
  await expect(progress.getByText("Use of funds · Purchase inventory", { exact: true })).toBeVisible();
  await expect(progress.getByText("Email verified", { exact: true })).toBeVisible();
  await expect(progress.getByText("Mobile unverified", { exact: true })).toBeVisible();
  expect(f.calls).toHaveLength(0);
  await progress.getByRole("button", { name: "Send resume email" }).click();
  await expect(progress.getByRole("status")).toHaveText("Resume instructions sent to the applicant's saved email.");
  expect(f.calls).toEqual([{ method: "POST", path: "/api/v1/admin/funding-programs/ultraflex-cases/synthetic-draft-profile/resume-email", body: null }]);
  expect(f.errors).toEqual([]);
});

test("draft progress hides resume email for staff without permission", async ({ page }) => {
  const f = await fixture(page, { view: "draft", role: "loan_exec" });
  await expect(page.getByRole("region", { name: "UltraFlex application progress" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Send resume email" })).toHaveCount(0);
  expect(f.calls).toHaveLength(0);
});

test("bank criteria publish their own version with fixed three periods", async ({ page }) => {
  const f = await fixture(page, { view: "settings" });
  await expect(page.getByText("Policy v2", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Required complete periods", { exact: true })).toHaveValue("3");
  await page.getByLabel("Qualifying deposits per period ($)", { exact: true }).fill("32000");
  await page.getByRole("button", { name: "Publish bank criteria", exact: true }).click();
  await page.getByRole("dialog", { name: "Review before running" }).getByRole("button", { name: "Publish bank criteria", exact: true }).click();
  await expect(page.getByText("Bank criteria v3 published.")).toBeVisible();
  expect(f.calls.find(call => call.method === "PUT")?.body).toMatchObject({ expected_version: 2, bank: { required_periods: 3, min_qualifying_deposits: "32000" } });
  expect(f.errors).toEqual([]);
});

test("policy version conflict requires current-policy reload", async ({ page }) => {
  const f = await fixture(page, { view: "settings", policyConflict: true });
  await page.getByLabel("True average daily balance per period ($)", { exact: true }).fill("3500");
  await page.getByRole("button", { name: "Publish bank criteria", exact: true }).click();
  await page.getByRole("dialog", { name: "Review before running" }).getByRole("button", { name: "Publish bank criteria", exact: true }).click();
  await expect(page.getByText("The bank criteria changed in another session.", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Publish bank criteria", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Reload bank criteria", exact: true }).click();
  await expect(page.getByText("Policy v3", { exact: true })).toBeVisible();
  expect(f.errors).toEqual([]);
});

test("held release needs a reason and explicit external handoff confirmation", async ({ page }) => {
  const f = await fixture(page);
  await expect(page.getByText("Example Bank ••1234", { exact: true })).toBeVisible();
  await expect(page.getByText("Not verified", { exact: true }).first()).toBeVisible();
  const release = page.getByRole("button", { name: "Review and release to Quidity" });
  await expect(release).toBeDisabled();
  await page.getByLabel("UltraFlex release reason").fill("Bank evidence reviewed manually.");
  await release.click();
  await expect(page.getByText("This sends the saved authorized application", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  expect(f.calls.filter(call => call.method === "POST")).toHaveLength(0);
  await release.click(); await page.getByRole("button", { name: "Release to Quidity", exact: true }).click();
  await expect(page.getByText("Delivery pending", { exact: true })).toBeVisible();
  expect(f.calls.filter(call => call.method === "POST")).toHaveLength(1);
  expect(f.calls.find(call => call.method === "POST")?.body).toEqual({ reason: "Bank evidence reviewed manually." });
  expect(f.errors).toEqual([]);
});

test("actual approval requires staff evidence and records only the actual amount", async ({ page }) => {
  const f = await fixture(page, { canDecision: true });
  await page.getByLabel("UltraFlex lender decision").selectOption("approved");
  await page.getByLabel("UltraFlex approved amount").fill("47500.25");
  const action = page.getByRole("button", { name: "Review and record decision" });
  await expect(action).toBeDisabled();
  await page.getByLabel("UltraFlex decision evidence").selectOption("staff-proof");
  await action.click(); await page.getByRole("button", { name: "Record lender decision", exact: true }).click();
  await expect(page.getByText("Lender approved $47,500.25", { exact: true })).toBeVisible();
  expect(f.calls.find(call => call.method === "POST")?.body).toEqual({ decision: "approved", approved_amount: "47500.25", evidence_file_id: "staff-proof" });
  expect(f.errors).toEqual([]);
});

test("uncertain mutation blocks repeat actions until confirmed full case refresh", async ({ page }) => {
  const f = await fixture(page, { canDecision: true, loseResponse: true });
  await page.getByLabel("UltraFlex lender decision").selectOption("declined");
  await page.getByLabel("UltraFlex decision evidence").selectOption("staff-proof");
  await page.getByRole("button", { name: "Review and record decision" }).click();
  await page.getByRole("button", { name: "Record lender decision", exact: true }).click();
  await expect(page.getByText("The action could not be confirmed.", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Review and record decision" })).toBeDisabled();
  await page.getByRole("button", { name: "Refresh case", exact: true }).click();
  await expect(page.getByText("Lender declined this application", { exact: true })).toBeVisible();
  expect(f.calls.filter(call => call.method === "POST")).toHaveLength(1);
  expect(f.errors).toEqual([]);
});

test("missing staff proof cannot publish a decision", async ({ page }) => {
  const f = await fixture(page, { canDecision: true, noFiles: true });
  await expect(page.getByText("No staff-uploaded documents are available.", { exact: false })).toBeVisible();
  await page.getByLabel("UltraFlex lender decision").selectOption("declined");
  await expect(page.getByRole("button", { name: "Review and record decision" })).toBeDisabled();
  expect(f.calls.filter(call => call.method === "POST")).toHaveLength(0);
});

test("non-admins cannot load either staff-only panel", async ({ page }) => {
  for (const view of ["case", "settings"]) {
    const f = await fixture(page, { role: "loan_exec", view });
    await expect(page.getByRole("heading", { name: "UltraFlex review" })).toHaveCount(0);
    expect(f.calls).toHaveLength(0); expect(f.errors).toEqual([]);
  }
});

test("ordinary files hide the staged panel after a clean 404", async ({ page }) => {
  const f = await fixture(page, { missing: true });
  await expect(page.getByText("Checking for a staged UltraFlex application…")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "UltraFlex case review" })).toHaveCount(0);
  expect(f.errors).toEqual([]);
});
