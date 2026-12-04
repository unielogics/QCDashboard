import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const ORIGIN = "https://deal-economics.test";
const PROFILE = "99000000-0000-4000-8000-000000000051";
const OTHER_PROFILE = "99000000-0000-4000-8000-000000000052";
const ORIGINATION = "99000000-0000-4000-8000-000000000053";
const CONSULTING = "99000000-0000-4000-8000-000000000054";
type FeeRow = { id: string; label: string; category: string; method: "fixed" | "percent"; value: number | null; basis: string; amount: number | null; enabled: boolean; payer: string; recipient_role: string; applicability: string; applies: boolean };
type Options = { percent?: boolean; unavailable?: boolean; noAccepted?: boolean; acceptedAmount?: number; pricingLoanAmount?: number; originationValue?: number; zero?: boolean; missing?: boolean; cap?: number; multiple?: boolean; readonlyFees?: boolean; noCollection?: boolean; noWaiver?: boolean; holdPatch?: boolean; conflict?: boolean; cell?: "pricing" | "unavailable" | "proposal" | "zero" };
type RecordRow = Record<string, unknown> & { id: string; source_id: string; profile_id: string; accepted_amount: number | null; fee_economics: ReturnType<typeof economics> };
let script: Buffer, css: Buffer;

function economics(options: Options = {}, other = false) {
  const accepted = options.unavailable || options.noAccepted ? null : options.acceptedAmount ?? (other ? 80_000 : 100_000);
  const rows: FeeRow[] = [
    { id: ORIGINATION, label: "Recorded origination", category: "origination", method: options.percent || options.unavailable ? "percent" : "fixed", value: options.missing ? null : options.zero ? 0 : options.originationValue ?? (options.percent || options.unavailable ? 5 : other ? 1000 : 6500), basis: "loan_amount", amount: null, enabled: true, payer: "borrower", recipient_role: "platform", applicability: "all", applies: true },
    { id: CONSULTING, label: "Recorded consulting", category: "consulting", method: "fixed", value: options.missing ? null : options.zero ? 0 : 500, basis: "loan_amount", amount: null, enabled: true, payer: "borrower", recipient_role: "platform", applicability: "all", applies: true },
  ];
  if (options.multiple) rows.push({ ...rows[0], id: "99000000-0000-4000-8000-000000000055", label: "Separate origination line", method: "fixed", value: 250 });
  return { ...calculateEconomics(rows, accepted, 7, !(options.readonlyFees || options.multiple)), pricing_loan_amount: options.pricingLoanAmount ?? 100_000 };
}
function calculateEconomics(input: FeeRow[], accepted: number | null, revision: number, editable = true) {
  const rows = input.map(row => ({ ...row, amount: row.value == null ? null : row.method === "fixed" ? row.value : accepted == null ? null : Math.round(accepted * row.value) / 100 }));
  const category = (kind: string) => { const matching = rows.filter(row => row.category === kind); return matching.some(row => row.amount == null) ? null : matching.reduce((sum, row) => sum + (row.amount ?? 0), 0); };
  const origination = category("origination"), consulting = category("consulting");
  const control = (kind: string) => { const matching = rows.filter(row => row.category === kind); return matching.length === 1 ? { row_id: matching[0].id, method: matching[0].method, value: matching[0].value, editable } : null; };
  return { source: "deal_budget", budget_revision: revision, currency: "USD", pricing_loan_amount: 100_000, amount_basis: accepted == null ? "unavailable" : "accepted_amount", basis_amount: accepted, origination_amount: origination, consulting_amount: consulting, total_amount: origination == null || consulting == null ? null : origination + consulting, known_subtotal: rows.reduce((sum, row) => sum + (row.amount ?? 0), 0), complete: rows.every(row => row.amount != null), rows, origination_pricing: control("origination"), consulting_pricing: control("consulting") };
}
function record(options: Options, other = false): RecordRow {
  const fee = economics(options, other);
  return { id: other ? "file-b" : "file-a", source_kind: "intake", source_id: other ? "file-b" : "file-a", profile_id: other ? OTHER_PROFILE : PROFILE, title: other ? "Example second file" : "Example fixed-fee file", label: "Example file", vertical: "mca", pipeline_status: "in_underwriting", approved_amount: 300_000, accepted_amount: fee.basis_amount, forecast_fee_points: options.percent ? 5 : null, forecast_consulting_fee: options.zero ? 0 : 500, estimated_close_date: null, funded_amount: null, qc_fee_cap_percent: options.cap ?? null, qc_fee_review_required: options.cap != null, qc_fee_review_reason: options.cap == null ? null : "Review this recorded fee against the configured program cap.", fee_label: "Origination fee", fee_economics: fee, forecast_earnings: fee.total_amount };
}

test.beforeAll(async () => {
  const root = process.cwd(), require = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(require.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const directory = await mkdtemp(path.join(os.tmpdir(), "qc-deal-economics-"));
  execFileSync(process.execPath, [require.resolve("tailwindcss/lib/cli.js"), "-i", "src/app/globals.css", "-o", path.join(directory, "globals.css")], { cwd: root, stdio: "ignore" });
  const names = [...(await readFile(path.join(root, "src/hooks/useApi.ts"), "utf8")).matchAll(/export (?:async )?(?:function|const|class) (\w+)/g)].map(match => match[1]);
  const mocks: Record<string, string> = {
    "@/hooks/useApi": `import{useMutation,useQueryClient}from'@tanstack/react-query';const call=(...args)=>window.fixtureApi(...args);${names.map(name => name === "useAuthedApi" ? "export const useAuthedApi=()=>call;" : name === "useCurrentUser" ? "export const useCurrentUser=()=>({data:{id:'synthetic-staff',role:'super_admin'},authReady:true,authScope:'clerk:synthetic:session'});" : name === "useDevUser" ? "export const useDevUser=()=>null;" : name === "useUpdateOperatorFileEconomics" ? "export const useUpdateOperatorFileEconomics=()=>{const client=useQueryClient();return useMutation({mutationFn:({sourceKind,sourceId,body})=>call('/operator-files/'+sourceKind+'/'+sourceId+'/economics',{method:'PATCH',body:JSON.stringify(body)}),onSuccess:result=>client.invalidateQueries({queryKey:['payments','summary',result.profile_id]})})};" : `export const ${name}=()=>({data:null,isLoading:false,isPending:false});`).join("\n")}`,
    "next/link": "export default function Link({href,children,...props}){return <a href={href} {...props}>{children}</a>}",
    "next/navigation": "export const useRouter=()=>({push:()=>{}});export const useParams=()=>({});export const usePathname=()=>'/synthetic';export const useSearchParams=()=>new URLSearchParams();",
  };
  await esbuild.build({ stdin: { resolveDir: root, loader: "tsx", contents: `
import React,{useState}from'react';import{createRoot}from'react-dom/client';import{QueryClient,QueryClientProvider}from'@tanstack/react-query';
import{FileEconomicsDrawer}from'@/components/operator/FileEconomicsDrawer';import{FileFeeEconomics}from'@/components/operator/FileFeeEconomics';import{ConfirmationProvider}from'@/components/design-system/ConfirmationProvider';import{api}from'@/lib/api';import'@/app/globals.css';import'@/app/app-extras.css';
const client=new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}});window.fixtureApi=(p,o={})=>api(p,{...o,authToken:'synthetic-staff-token'});
function App(){const[row,setRow]=useState(window.fixtureRows[0]),[open,setOpen]=useState(!location.search.includes('cell'));window.fixtureSwitchFile=()=>setRow(window.fixtureRows[1]);window.fixtureReopen=()=>setOpen(true);window.fixtureApprovedChange=()=>setRow(value=>({...value,approved_amount:900000}));return <main className='app' style={{display:'block',padding:16}}><button onClick={()=>setOpen(true)}>Open economics</button><section aria-label='Pipeline fee economics' style={{width:'min(360px,100%)',marginTop:16,padding:12,border:'1px solid var(--line)'}}><FileFeeEconomics row={row}/></section><FileEconomicsDrawer open={open} row={row} onClose={()=>setOpen(false)} onSaved={result=>{window.fixtureSaved.push(result);setRow(value=>({...value,...result}))}}/></main>}
createRoot(document.getElementById('root')).render(<QueryClientProvider client={client}><ConfirmationProvider><App/></ConfirmationProvider></QueryClientProvider>);
` }, outfile: path.join(directory, "app.js"), bundle: true, platform: "browser", format: "iife", jsx: "automatic", nodePaths: [path.join(root, "node_modules")], alias: { "@/app/globals.css": path.join(directory, "globals.css"), "@": path.join(root, "src") }, define: { "process.env": JSON.stringify({ NODE_ENV: "development", NEXT_PUBLIC_API_URL: ORIGIN }) }, loader: { ".module.css": "local-css" }, logLevel: "silent", plugins: [{ name: "synthetic-hooks", setup(build: { onResolve: (o: { filter: RegExp }, cb: (a: { path: string }) => unknown) => void; onLoad: (o: { filter: RegExp; namespace: string }, cb: (a: { path: string }) => unknown) => void }) { build.onResolve({ filter: /.*/ }, a => a.path in mocks ? { path: a.path, namespace: "synthetic" } : undefined); build.onLoad({ filter: /.*/, namespace: "synthetic" }, a => ({ contents: mocks[a.path], loader: "tsx", resolveDir: root })); } }] });
  [script, css] = await Promise.all([readFile(path.join(directory, "app.js")), readFile(path.join(directory, "app.css"))]);
});

type Observed = { path: string; method: string; body?: Record<string, unknown> };
async function fixture(page: Page, options: Options = {}) {
  const records = [record(options), record({}, true)], requests: Observed[] = [], errors: string[] = [];
  if (options.cell) {
    const current = records[0];
    const rows = current.fee_economics.rows.map(row => options.cell === "unavailable" ? { ...row, value: null } : options.cell === "zero" ? { ...row, value: 0 } : row.category === "consulting" ? { ...row, method: "percent" as const, value: 1.5 } : row);
    current.fee_economics = calculateEconomics(rows, current.accepted_amount, 7);
    current.forecast_earnings = current.fee_economics.total_amount;
    current.forecast_origination_earnings = current.fee_economics.origination_amount;
    current.forecast_consulting_earnings = current.fee_economics.consulting_amount;
    if (options.cell === "unavailable") { current.forecast_fee_points = 99; current.forecast_consulting_fee = 9000; }
    if (options.cell === "proposal") { current.accepted_amount = null; current.fee_economics.amount_basis = "proposal_amount"; current.forecast_earnings = null; current.forecast_origination_earnings = null; current.forecast_consulting_earnings = null; }
  }
  let release: (() => void) | undefined, completed = 0;
  const gate = options.holdPatch ? new Promise<void>(resolve => { release = resolve; }) : null;
  const allocations = new Map<string, Record<string, unknown>>();
  if (options.noWaiver) allocations.set(PROFILE, { id: "previous-waiver", version: 3, collection_mode: "split", gross_fee: 7000, client_ach_amount: 6000, origination_client_ach_amount: 5500, consulting_client_ach_amount: 500, bank_direct_amount: 0, external_amount: 0, deferred_amount: 0, waived_amount: 1000, unallocated_amount: 0, is_balanced: true, is_current: true, updated_at: "2026-12-03T15:00:00Z" });
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", async route => {
    const request = route.request(), url = new URL(request.url()); expect(url.origin).toBe(ORIGIN);
    if (!url.pathname.startsWith("/api/v1/")) return route.fulfill(url.pathname === "/app.js" ? { contentType: "text/javascript", body: script } : url.pathname === "/app.css" ? { contentType: "text/css", body: css } : { contentType: "text/html", body: `<!doctype html><html><head><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script>window.fixtureRows=${JSON.stringify(records)};window.fixtureSaved=[];</script><script src="/app.js"></script></body></html>` });
    expect(request.headers().authorization).toBe("Bearer synthetic-staff-token");
    const p = url.pathname.slice(7), method = request.method(), body = method === "GET" ? undefined : request.postDataJSON(); requests.push({ path: p, method, ...(body ? { body } : {}) });
    const current = records[p.includes(OTHER_PROFILE) || p.includes("file-b") ? 1 : 0];
    if (method === "GET" && p.endsWith("/payments/summary")) {
      const fees = current.fee_economics;
      return route.fulfill({ json: { profile_id: current.profile_id, origination_fee: fees.origination_amount ?? 0, consulting_fee: fees.consulting_amount ?? 0, gross_expected_fee: fees.total_amount ?? 0, allocation: allocations.get(current.profile_id) ?? null, permissions: { can_edit_allocation: !options.noCollection, can_waive: !options.noWaiver }, fee_economics: fees } });
    }
    if (method === "PUT" && p.endsWith("/payments/fee-allocation")) {
      const { expected_record_version: _version, reason: _reason, ...values } = body; void _version; void _reason;
      const allocation = { ...values, id: "allocation-a", version: 2, gross_fee: current.fee_economics.total_amount, unallocated_amount: 0, is_balanced: true, is_current: true, updated_at: "2026-12-04T19:00:00Z" }; allocations.set(current.profile_id, allocation);
      return route.fulfill({ json: allocation });
    }
    if (method === "PATCH" && /^\/operator-files\/intake\/file-[ab]\/economics$/.test(p)) {
      if (gate) await gate;
      if (options.conflict) return route.fulfill({ status: 409, json: { detail: "Fee budget changed in another session. Reload before saving." } });
      if (body.fee_pricing) {
        expect(body).not.toHaveProperty("forecast_fee_points"); expect(body).not.toHaveProperty("forecast_consulting_fee");
        const pricing = body.fee_pricing as { expected_budget_revision: number; origination?: { row_id?: string | null; method: "fixed" | "percent"; value: number | null }; consulting?: { row_id?: string | null; method: "fixed" | "percent"; value: number | null } };
        expect(pricing.expected_budget_revision).toBe(current.fee_economics.budget_revision);
        const rows = current.fee_economics.rows.map(row => { const changed = row.category === "origination" ? pricing.origination : pricing.consulting; return changed && (changed.row_id == null || changed.row_id === row.id) ? { ...row, method: changed.method, value: changed.value } : row; });
        current.fee_economics = calculateEconomics(rows, body.accepted_amount ?? current.accepted_amount, current.fee_economics.budget_revision + 1);
      }
      if ("accepted_amount" in body) current.accepted_amount = body.accepted_amount;
      current.fee_economics = calculateEconomics(current.fee_economics.rows, current.accepted_amount, current.fee_economics.budget_revision, !(options.readonlyFees || options.multiple));
      const result = { ...current, ...body, forecast_earnings: current.fee_economics.total_amount }; completed++;
      return route.fulfill({ json: result }).catch(() => { /* A departed drawer may abort a deliberately held response. */ });
    }
    throw new Error(`Unexpected deal economics fixture request: ${method} ${p}`);
  });
  await page.goto(ORIGIN + (options.cell ? "/?cell" : "/")); await expect(options.cell ? page.getByRole("region", { name: "Pipeline fee economics", exact: true }) : drawer(page)).toBeVisible();
  return { requests, errors, release: () => release?.(), completed: () => completed, records };
}
const drawer = (page: Page) => page.getByRole("dialog", { name: "Edit deal economics", exact: true });
const writes = (f: Awaited<ReturnType<typeof fixture>>) => f.requests.filter(row => row.method !== "GET");
const forecast = (page: Page) => drawer(page).getByLabel("Deal economics summary", { exact: true });
const value = (page: Page, category = "Origination") => drawer(page).getByRole("region", { name: `${category} fee`, exact: true }).getByRole("spinbutton");
const method = (page: Page, category = "Origination") => ({ selectOption: (choice: string) => drawer(page).getByRole("group", { name: `${category} fee method`, exact: true }).getByRole("button", { name: choice === "percent" ? "Percentage" : "Flat fee", exact: true }).click() });
const save = (page: Page) => drawer(page).getByRole("button", { name: "Save deal economics", exact: true });
async function collection(page: Page) { await drawer(page).getByRole("tab", { name: "Collection", exact: true }).click(); return drawer(page).getByRole("region", { name: "How will QC receive these fees?", exact: true }); }

test("fixed canonical fees show one compact forecast, with collection kept on its own tab", async ({ page }, info) => {
  const f = await fixture(page); await expect(drawer(page).getByRole("tab", { name: "Earnings", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(forecast(page)).toContainText("$7,000"); await expect(value(page)).toHaveValue("6500"); await expect(value(page, "Consulting")).toHaveValue("500");
  await expect(drawer(page).getByRole("tabpanel", { name: "Earnings", exact: true })).toContainText("$300,000"); await expect(forecast(page)).toContainText("$100,000"); await expect(drawer(page).getByRole("radiogroup", { name: "Fee payment source" })).toHaveCount(0);
  await page.evaluate(() => (window as unknown as { fixtureApprovedChange: () => void }).fixtureApprovedChange()); await expect(forecast(page)).toContainText("$7,000");
  const summary = await forecast(page).boundingBox(); expect(summary!.height).toBeLessThan(180);
  expect(await drawer(page).evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: info.outputPath("deal-economics-earnings.png"), fullPage: false });
  const allocations = await collection(page), choices = allocations.getByRole("radio"); await expect(choices).toHaveCount(4);
  const bounds = await choices.evaluateAll(nodes => nodes.map(node => { const b = node.getBoundingClientRect(); return { x: b.x, y: b.y, height: b.height }; }));
  expect(new Set(bounds.map(b => Math.round(b.y))).size).toBeLessThanOrEqual(2); expect(bounds.every(b => b.height >= 44)).toBe(true); expect(Math.max(...bounds.map(b => b.y + b.height)) - Math.min(...bounds.map(b => b.y))).toBeLessThan(160);
  await page.screenshot({ path: info.outputPath("deal-economics-collection.png"), fullPage: false }); expect(writes(f)).toEqual([]); expect(f.errors).toEqual([]);
  await drawer(page).getByRole("tab", { name: "Collection", exact: true }).focus(); await page.keyboard.press("Home"); await expect(drawer(page).getByRole("tab", { name: "Earnings", exact: true })).toBeFocused(); await expect(value(page)).toHaveValue("6500");
  await page.keyboard.press("End"); await expect(drawer(page).getByRole("tab", { name: "Collection", exact: true })).toBeFocused(); await expect(allocations).toBeVisible();
  if (info.project.name === "desktop-1600") {
    await page.setViewportSize({ width: 680, height: 1000 });
    const narrow = await choices.evaluateAll(nodes => nodes.map(node => { const b = node.getBoundingClientRect(); return { y: Math.round(b.y), h: b.height }; }));
    expect(new Set(narrow.map(b => b.y)).size).toBeLessThanOrEqual(2); expect(narrow.every(b => b.h >= 44)).toBe(true); expect(await drawer(page).evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: info.outputPath("deal-economics-narrow-collection.png"), fullPage: false });
  }
});

test("fixed and percentage fee methods save exact canonical rows with their revision", async ({ page }) => {
  const f = await fixture(page); await method(page).selectOption("percent"); await value(page).fill("5"); await method(page, "Consulting").selectOption("percent"); await value(page, "Consulting").fill("1");
  await expect(forecast(page)).toContainText("$6,000"); await save(page).click(); await expect.poll(() => writes(f).length).toBe(1);
  expect(writes(f)[0].body).toMatchObject({ fee_pricing: { expected_budget_revision: 7, origination: { row_id: ORIGINATION, method: "percent", value: 5 }, consulting: { row_id: CONSULTING, method: "percent", value: 1 } } });
  await expect.poll(() => f.records[0].fee_economics.budget_revision).toBe(8); expect(f.records[0].fee_economics.rows).toHaveLength(2); expect(f.errors).toEqual([]);
});

test("MCA pricing above the former default is allowed without an explicit cap and uses accepted amount only", async ({ page }) => {
  const f = await fixture(page, { percent: true }); await expect(value(page)).toHaveValue("5"); await expect(forecast(page)).toContainText("$5,500"); await expect(drawer(page)).not.toContainText("3.00%");
  await value(page).fill("6"); await drawer(page).getByRole("spinbutton", { name: "Accepted amount", exact: true }).fill("200000"); await expect(forecast(page)).toContainText("$12,500"); await expect(save(page)).toBeEnabled(); await save(page).click();
  await expect.poll(() => writes(f).length).toBe(1); expect(writes(f)[0].body).toMatchObject({ accepted_amount: 200000, fee_pricing: { origination: { method: "percent", value: 6 } } }); expect(f.errors).toEqual([]);
});

test("an explicitly configured cap preserves the historical fee for review and blocks new excess pricing", async ({ page }) => {
  const f = await fixture(page, { cap: 2 }); await expect(value(page)).toHaveValue("6500"); await expect(forecast(page)).toContainText("$7,000"); await expect(drawer(page)).toContainText("configured program cap");
  await value(page).fill("2000.01"); await expect(save(page)).toBeDisabled(); await value(page).fill("2000"); await expect(save(page)).toBeEnabled();
  await method(page).selectOption("percent"); await value(page).fill("2.01"); await expect(save(page)).toBeDisabled(); await value(page).fill("2"); await expect(save(page)).toBeEnabled(); expect(writes(f)).toEqual([]); expect(f.errors).toEqual([]);
});

test("a flat fee cap uses the larger gross pricing loan, not the smaller accepted earnings amount", async ({ page }) => {
  const f = await fixture(page, { cap: 2, acceptedAmount: 50_000, pricingLoanAmount: 500_000, originationValue: 6000 });
  await value(page).fill("6500"); await expect(forecast(page)).toContainText("$7,000"); await expect(save(page)).toBeEnabled();
  await save(page).click(); await expect.poll(() => writes(f).length).toBe(1); expect(writes(f)[0].body).toMatchObject({ fee_pricing: { origination: { method: "fixed", value: 6500 } } }); expect(f.errors).toEqual([]);
});

test("a flat fee cap still blocks excess against the smaller gross pricing loan", async ({ page }) => {
  const f = await fixture(page, { cap: 2, acceptedAmount: 500_000, pricingLoanAmount: 100_000, originationValue: 6000 });
  await value(page).fill("6500"); await expect(save(page)).toBeDisabled(); await expect(drawer(page)).toContainText("configured 2%"); expect(writes(f)).toEqual([]); expect(f.errors).toEqual([]);
});

for (const scenario of ["flat-without-basis", "percentage-without-basis", "zero", "missing"] as const) {
  test(`${scenario} remains distinct from an invented zero or approved-amount fallback`, async ({ page }) => {
    const f = await fixture(page, scenario === "flat-without-basis" ? { noAccepted: true } : scenario === "percentage-without-basis" ? { unavailable: true } : scenario === "zero" ? { zero: true } : { missing: true });
    if (scenario === "flat-without-basis") await expect(forecast(page)).toContainText("$7,000");
    else if (scenario === "zero") { await expect(forecast(page)).toContainText("$0"); await expect(value(page)).toHaveValue("0"); }
    else { await expect(forecast(page).locator("strong").first()).toHaveText("Not available"); await expect(forecast(page)).not.toContainText("$15,500"); }
    expect(writes(f)).toEqual([]); expect(f.errors).toEqual([]);
  });
}

for (const scenario of ["multiple", "readonly"] as const) {
  test(`${scenario} pricing supports metadata saves without rewriting aggregate fees`, async ({ page }) => {
    const f = await fixture(page, scenario === "multiple" ? { multiple: true } : { readonlyFees: true });
    const origination = value(page); if (await origination.count()) await expect(origination).toBeDisabled();
    if (scenario === "multiple") await expect(drawer(page)).toContainText("Separate origination line");
    await drawer(page).getByLabel("Expected closing date", { exact: true }).fill("2026-12-20"); await save(page).click(); await expect.poll(() => writes(f).length).toBe(1);
    expect(writes(f)[0].body).not.toHaveProperty("fee_pricing"); expect(writes(f)[0].body).not.toHaveProperty("forecast_fee_points"); expect(writes(f)[0].body).not.toHaveProperty("forecast_consulting_fee"); expect(f.records[0].fee_economics.rows).toHaveLength(scenario === "multiple" ? 3 : 2); expect(f.errors).toEqual([]);
  });
}

test("collection permissions stay enforced without sending or releasing money", async ({ page }) => {
  const f = await fixture(page, { noCollection: true }), allocations = await collection(page);
  await expect(allocations.getByRole("radio")).toHaveCount(4); for (const choice of await allocations.getByRole("radio").all()) await expect(choice).toBeDisabled();
  await expect(allocations.getByRole("button", { name: "Save fee allocation", exact: true })).toBeDisabled(); await drawer(page).getByRole("tab", { name: "Earnings", exact: true }).click(); await expect(value(page)).toHaveValue("6500"); expect(writes(f)).toEqual([]); expect(f.errors).toEqual([]);
});

test("editing earnings locks collection until saved and reconciles exact component allocation afterward", async ({ page }) => {
  const f = await fixture(page); await value(page).fill("6600"); let allocations = await collection(page);
  await expect(allocations.getByRole("button", { name: "Save fee allocation", exact: true })).toBeDisabled(); await expect(allocations).toContainText("Save Deal economics first"); expect(writes(f)).toEqual([]);
  await drawer(page).getByRole("tab", { name: "Earnings", exact: true }).click(); await save(page).click(); await expect.poll(() => f.completed()).toBe(1);
  allocations = await collection(page); await allocations.getByRole("radio", { name: "Split payment", exact: true }).click();
  const original = allocations.locator(".payment-line-allocation").first().getByRole("spinbutton", { name: /^Client ACH amount/ });
  await original.fill("6601"); await expect(allocations.getByRole("button", { name: "Save fee allocation", exact: true })).toBeDisabled();
  await original.fill("3500"); await allocations.getByRole("spinbutton", { name: "Funding source / closing amount", exact: true }).fill("3100"); await allocations.getByRole("button", { name: "Save fee allocation", exact: true }).click();
  await expect.poll(() => writes(f).filter(row => row.method === "PUT").length).toBe(1); expect(writes(f).find(row => row.method === "PUT")?.body).toMatchObject({ collection_mode: "split", client_ach_amount: 4000, origination_client_ach_amount: 3500, consulting_client_ach_amount: 500, bank_direct_amount: 3100, waived_amount: 0 });
  expect(writes(f).every(row => row.method === "PATCH" || row.path.endsWith("/payments/fee-allocation"))).toBe(true); expect(f.errors).toEqual([]);
});

test("operators without waiver permission preserve existing waived dollars when choosing a new source", async ({ page }) => {
  const f = await fixture(page, { noWaiver: true }), allocations = await collection(page);
  await allocations.getByRole("radio", { name: "Funding source", exact: true }).click(); await expect(allocations.getByRole("radio", { name: "Waived", exact: true })).toBeDisabled();
  await expect(allocations.getByRole("spinbutton", { name: "Waived amount", exact: true })).toHaveValue("1000"); await expect(allocations.getByRole("spinbutton", { name: "Waived amount", exact: true })).toBeDisabled();
  await allocations.getByRole("button", { name: "Save fee allocation", exact: true }).click(); await expect.poll(() => writes(f).length).toBe(1); expect(writes(f)[0].body).toMatchObject({ collection_mode: "bank_direct", bank_direct_amount: 6000, waived_amount: 1000, expected_record_version: 3 }); expect(f.errors).toEqual([]);
});

test("a source revision conflict retains the exact fee draft without an automatic second write", async ({ page }) => {
  const f = await fixture(page, { conflict: true }); await value(page).fill("6400"); await save(page).click(); await expect(drawer(page)).toContainText("Fee budget changed in another session"); await expect(value(page)).toHaveValue("6400"); expect(writes(f)).toHaveLength(1); expect(writes(f)[0].body).toMatchObject({ fee_pricing: { expected_budget_revision: 7, origination: { value: 6400 } } }); expect(f.errors).toEqual([]);
});

test("switching files clears an unsaved fee draft and ignores a late saved acknowledgement", async ({ page }) => {
  const f = await fixture(page, { holdPatch: true }); await value(page).fill("6400"); await save(page).click(); await expect.poll(() => writes(f).length).toBe(1);
  await page.evaluate(() => (window as unknown as { fixtureSwitchFile: () => void }).fixtureSwitchFile()); await expect(value(page)).toHaveValue("1000"); await expect(forecast(page)).toContainText("$1,500");
  f.release(); await expect.poll(f.completed).toBe(1); await expect(value(page)).toHaveValue("1000"); await expect(forecast(page)).toContainText("$1,500"); expect(await page.evaluate(() => (window as unknown as { fixtureSaved: unknown[] }).fixtureSaved)).toEqual([]); expect(f.errors).toEqual([]);
});

for (const scenario of ["pricing", "unavailable", "proposal", "zero"] as const) {
  test(`pipeline ${scenario} displays canonical pricing and exact accepted earnings without extra reads`, async ({ page }, info) => {
    const f = await fixture(page, { cell: scenario }), cell = page.getByRole("region", { name: "Pipeline fee economics", exact: true });
    if (scenario === "pricing") {
      await expect(cell).toContainText("$8,000"); await expect(cell).toContainText("$6,500 fixed"); await expect(cell).toContainText("1.5%"); await expect(cell.getByRole("img", { name: /Accepted fee breakdown/ })).toHaveCount(1);
      await page.screenshot({ path: info.outputPath("pipeline-fee-economics.png"), fullPage: false });
    } else if (scenario === "zero") { await expect(cell).toContainText("$0"); await expect(cell.getByRole("img")).toHaveCount(0); }
    else { await expect(cell.locator("strong").first()).toHaveText("Not available"); await expect(cell).not.toContainText("99%"); if (scenario === "proposal") await expect(cell).toContainText("Proposal preview"); }
    expect(await cell.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1); expect(f.requests).toEqual([]); expect(f.errors).toEqual([]);
  });
}

