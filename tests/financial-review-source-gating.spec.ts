import { expect, test, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const ORIGIN = "https://financial-source-gating.test";
let script: Buffer, css: Buffer;
test.beforeAll(async () => {
  const root = process.cwd(), require = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(require.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const directory = await mkdtemp(path.join(os.tmpdir(), "qc-financial-source-gating-"));
  const workspace = { body: { no_debt: false, debts: [{ id: "row-one", lender: "Example lender", status: "active", balance: "60000", monthly_payment: "5000", payment_amount: "5000", payment_frequency: "monthly", originated_on: "2025-01-01", original_amount: "100000", evidence_links: [] }] }, draft: { dirty: true, revision: 2 }, completion: { complete: false, missing_fields: ["row-one.rate"] }, accepted_completion: null, current_version_id: null, versions: [{ id: "version-one", version_number: 1, created_at: "2026-12-01T12:00:00Z", pdf_file_id: "saved-pdf" }], evidence: [] };
  const mocks: Record<string, string> = {
    "@/hooks/useApi": "export const useCurrentUser=()=>({authReady:true,authScope:'staff:session',data:{id:'staff-one',role:'super_admin'}});",
    "next/link": "export default function Link({href,children,...props}){return<a href={href} {...props}>{children}</a>}",
    "next/navigation": "export const useRouter=()=>({push:()=>{},replace:()=>{}});export const usePathname=()=>location.pathname;export const useSearchParams=()=>new URLSearchParams(location.search);",
    "@/hooks/useDebtScheduleReview": `export const useDebtScheduleWorkspace=()=>({data:${JSON.stringify(workspace)},isLoading:false,error:null,refetch:async()=>({})});`,
    "./FinancialWorkspace": "export const FinancialWorkspace=()=> <section aria-label='Source editor'>Canonical financial form</section>;",
    "./DebtScheduleIntakeActions": "export const DebtScheduleIntakeActions=()=> <section aria-label='Source intake mutations'><button onClick={()=>window.sourceWrites++}>Draft from documents</button><button onClick={()=>window.sourceWrites++}>Apply source proposal</button></section>;",
    "./RecurringCard": "export const RecurringCard=()=>null;", "./OverdraftCard": "export const OverdraftCard=()=>null;", "./AccountMovementsCard": "export const AccountMovementsCard=()=>null;", "./AdvancesCard": "export const AdvancesCard=()=>null;",
    "./FinancialCalculationReview": "export const FinancialCalculationReview=p=><section aria-label='Calculation source controls'><p>Calculation inputs remain available</p>{p.canEdit?<button>Correct source metric</button>:null}</section>;",
  };
  await esbuild.build({ stdin: { resolveDir: root, loader: "tsx", contents: `
    import React,{useState}from'react';import{createRoot}from'react-dom/client';import{QueryClient,QueryClientProvider}from'@tanstack/react-query';import{FinancialReviewDrawer}from'@/components/file/cockpit/FinancialReviewDrawer';import{DebtScheduleReviewPanel}from'@/components/application/DebtScheduleReviewPanel';import{FileWorkspaceProvider}from'@/components/file/FileWorkspaceContext';import'@/app/globals.css';import'@/app/app-extras.css';window.sourceWrites=0;window.sourceOpenEvents=[];
    const client=new QueryClient();function App(){const query=new URLSearchParams(location.search),[editable,setEditable]=useState(!query.has('readonly')),[tab,setTab]=useState('schedule');window.fixtureEditable=setEditable;const panel=query.has('direct')?<DebtScheduleReviewPanel profileId='profile-one' inDrawer={query.has('in-drawer')} {...query.has('default')?{}:{canEdit:editable}}/>:<FinancialReviewDrawer open onClose={()=>{}} tab={tab} onTab={setTab} profileId='profile-one' businessName='Example Borrower' cockpit={{coverage:{},bank:{}}} months={[]} summary={{}} accountLabel='All accounts' canEdit={editable} canCorrectMetrics={editable} onRefresh={()=>{}} onOpenDebt={target=>window.sourceOpenEvents.push(target)} planContent={<section aria-label='Retained working plan'>Retained working plan: selected debt and loan terms stay visible.</section>}/>;return <QueryClientProvider client={client}><main className='app'>{query.has('file-context')?<FileWorkspaceProvider value={{intakeId:'intake-one',profileId:'profile-one',pageMode:false}}>{panel}</FileWorkspaceProvider>:panel}</main></QueryClientProvider>};createRoot(document.getElementById('root')).render(<App/>);
  ` }, outfile: path.join(directory, "app.js"), bundle: true, platform: "browser", format: "iife", jsx: "automatic", nodePaths: [path.join(root, "node_modules")], alias: { "@": path.join(root, "src") }, define: { "process.env.NODE_ENV": '"development"' }, loader: { ".module.css": "local-css" }, logLevel: "silent", plugins: [{ name: "unrelated-financial-services", setup(build: { onResolve: (args: { filter: RegExp }, callback: (args: { path: string }) => unknown) => void; onLoad: (args: { filter: RegExp; namespace: string }, callback: (args: { path: string }) => unknown) => void }) { build.onResolve({ filter: /.*/ }, args => args.path in mocks ? { path: args.path, namespace: "fixture" } : undefined); build.onLoad({ filter: /.*/, namespace: "fixture" }, args => ({ contents: mocks[args.path], loader: "tsx", resolveDir: root })); } }] });
  script = await readFile(path.join(directory, "app.js")); const config = require("tailwindcss/loadConfig")(path.join(root, "tailwind.config.ts"));
  css = Buffer.from((await require("postcss")([require("tailwindcss")({ ...config, content: [path.join(root, "src/**/*.{ts,tsx}")] })]).process(await readFile(path.join(directory, "app.css"), "utf8"), { from: path.join(directory, "app.css") })).css);
});
async function open(page: Page, query: string) {
  const errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
  await page.route(`${ORIGIN}/**`, route => { const url = new URL(route.request().url()); return route.fulfill(url.pathname === "/app.js" ? { contentType: "text/javascript", body: script } : url.pathname === "/app.css" ? { contentType: "text/css", body: css } : { contentType: "text/html", body: '<!doctype html><html><head><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>' }); });
  await page.goto(`${ORIGIN}/${query}`); return errors;
}
for (const fileContext of [false, true]) test(`source writes and ${fileContext ? "file links" : "editor buttons"} are gated while the working plan remains available`, async ({ page }) => {
  const errors = await open(page, `?readonly${fileContext ? "&file-context" : ""}`), dialog = page.getByRole("dialog", { name: "Advanced financial review — Example Borrower", exact: true });
  await expect(dialog.getByRole("region", { name: "Debt schedule details", exact: true })).toContainText("Example lender");
  await expect(dialog.getByRole("region", { name: "Source intake mutations" })).toHaveCount(0); await expect(dialog.getByRole("button", { name: "Manage Example lender", exact: true })).toHaveCount(0);
  if (fileContext) { const edit = dialog.getByText("Edit schedule", { exact: true }); await expect(edit).toHaveAttribute("aria-disabled", "true"); await expect(edit).not.toHaveAttribute("href"); await expect(dialog.getByRole("link")).toHaveCount(0); }
  else { await expect(dialog.getByRole("button", { name: "Edit schedule", exact: true })).toBeDisabled(); await expect(dialog.getByRole("button", { name: "Edit Example lender", exact: true })).toBeDisabled(); await expect(dialog.getByRole("button", { name: "Link files", exact: true })).toBeDisabled(); await expect(dialog.getByRole("button", { name: "PDFs and history", exact: true })).toBeDisabled(); }
  await dialog.getByRole("tab", { name: "Coverage plan", exact: true }).click(); await expect(dialog.getByRole("region", { name: "Retained working plan" })).toBeVisible();
  await dialog.getByRole("tab", { name: "Calculation inputs", exact: true }).click(); await expect(dialog).toContainText("Calculation inputs remain available"); await expect(dialog.getByRole("button", { name: "Correct source metric" })).toHaveCount(0);
  expect(await page.evaluate(() => ({ writes: (window as unknown as { sourceWrites: number }).sourceWrites, opens: (window as unknown as { sourceOpenEvents: unknown[] }).sourceOpenEvents }))).toEqual({ writes: 0, opens: [] });
  await page.evaluate(() => (window as unknown as { fixtureEditable: (value: boolean) => void }).fixtureEditable(true)); await expect(dialog.getByRole("button", { name: "Correct source metric" })).toBeVisible();
  await dialog.getByRole("tab", { name: "Working debt schedule", exact: true }).click(); await expect(dialog.getByRole("button", { name: "Draft from documents", exact: true })).toBeVisible(); await expect(dialog.getByRole("button", { name: "Apply source proposal", exact: true })).toBeVisible();
  if (fileContext) await expect(dialog.getByRole("link", { name: "Edit schedule", exact: true })).toHaveAttribute("href", /tool=forms/);
  else { await dialog.getByRole("button", { name: "Edit schedule", exact: true }).click(); expect(await page.evaluate(() => (window as unknown as { sourceOpenEvents: unknown[] }).sourceOpenEvents)).toEqual([{ view: "form" }]); }
  expect(errors).toEqual([]);
});
test("the panel remains editable by default and blocks direct form mounting when canEdit is false", async ({ page }) => {
  const errors = await open(page, "?direct&default"); await expect(page.getByRole("button", { name: "Draft from documents", exact: true })).toBeVisible(); await expect(page.getByRole("button", { name: "Edit schedule", exact: true })).toBeEnabled();
  await page.goto(`${ORIGIN}/?direct&in-drawer&readonly`); await expect(page.getByRole("region", { name: "Source editor" })).toHaveCount(0); await expect(page.getByText("Financial source editing is temporarily unavailable.", { exact: true })).toBeVisible();
  await page.evaluate(() => (window as unknown as { fixtureEditable: (value: boolean) => void }).fixtureEditable(true)); await expect(page.getByRole("region", { name: "Source editor" })).toBeVisible(); expect(errors).toEqual([]);
});
