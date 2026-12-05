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
type FeeRow = { id: string; label: string; category: string; method: "fixed" | "percent"; value: number | null; basis: string; amount: number | null; enabled: boolean; payer: string; recipient_role: string; applicability: string; applies: boolean; origin?: string };
type Options = { percent?: boolean; unavailable?: boolean; noAccepted?: boolean; acceptedAmount?: number; pricingLoanAmount?: number; originationValue?: number; zero?: boolean; missing?: boolean; cap?: number; multiple?: boolean; readonlyFees?: boolean; noCollection?: boolean; noWaiver?: boolean; holdPatch?: boolean; conflict?: boolean; cell?: "pricing" | "unavailable" | "proposal" | "zero" | "table" | "card"; projectedAmount?: number | null; projectedBasis?: "proposal_amount" | "requested_amount" | "approved_amount" | "actual_funded_amount"; projectedCurrency?: string | null; bucket?: boolean; virtualDefault?: boolean; defaultPricing?: boolean; privateProgram?: boolean; requestedAmount?: number; proposedAmount?: number; issued?: boolean; profileless?: boolean; atomic?: boolean; standalone?: boolean; holdRead?: boolean };
type RecordRow = Record<string, unknown> & { id: string; source_id: string; profile_id: string; accepted_amount: number | null; fee_economics: ReturnType<typeof economics> };
let script: Buffer, css: Buffer;

function economics(options: Options = {}, other = false) {
  const accepted = options.unavailable || options.noAccepted ? null : options.acceptedAmount ?? (other ? 80_000 : 100_000);
  const rows: FeeRow[] = [
    { id: ORIGINATION, label: "Recorded origination", category: "origination", method: options.percent || options.unavailable ? "percent" : "fixed", value: options.missing ? null : options.zero ? 0 : options.originationValue ?? (options.percent || options.unavailable ? 5 : other ? 1000 : 6500), basis: "loan_amount", amount: null, enabled: true, payer: "borrower", recipient_role: "platform", applicability: "all", applies: true },
    { id: CONSULTING, label: "Recorded consulting", category: "consulting", method: "fixed", value: options.missing ? null : options.zero ? 0 : 500, basis: "loan_amount", amount: null, enabled: true, payer: "borrower", recipient_role: "platform", applicability: "all", applies: true },
  ];
  if (options.multiple) rows.push({ ...rows[0], id: "99000000-0000-4000-8000-000000000055", label: "Separate origination line", method: "fixed", value: 250 });
  if (options.defaultPricing) Object.assign(rows[0], { method: "percent", value: options.privateProgram ? 6.5 : 4, origin: "program_default" });
  const calculation = calculateEconomics(rows, accepted ?? options.proposedAmount ?? options.requestedAmount ?? null, 7, !(options.readonlyFees || options.multiple));
  if (accepted == null && options.proposedAmount != null) calculation.amount_basis = "proposal_amount";
  else if (accepted == null && options.requestedAmount != null) calculation.amount_basis = "requested_amount";
  return { ...calculation, pricing_loan_amount: options.pricingLoanAmount ?? 100_000 };
}
function calculateEconomics(input: FeeRow[], accepted: number | null, revision: number, editable = true) {
  const rows = input.map(row => ({ ...row, amount: row.value == null ? null : row.method === "fixed" ? row.value : accepted == null ? null : Math.round(accepted * row.value) / 100 }));
  const category = (kind: string) => { const matching = rows.filter(row => row.category === kind); return matching.some(row => row.amount == null) ? null : matching.reduce((sum, row) => sum + (row.amount ?? 0), 0); };
  const origination = category("origination"), consulting = category("consulting");
  const control = (kind: string) => { const matching = rows.filter(row => row.category === kind); return matching.length === 1 ? { row_id: matching[0].id, method: matching[0].method, value: matching[0].value, editable, origin: matching[0].origin ?? "manual" } : null; };
  return { source: "deal_budget", budget_revision: revision, currency: "USD", pricing_loan_amount: 100_000, amount_basis: accepted == null ? "unavailable" : "accepted_amount", basis_amount: accepted, origination_amount: origination, consulting_amount: consulting, total_amount: origination == null || consulting == null ? null : origination + consulting, known_subtotal: rows.reduce((sum, row) => sum + (row.amount ?? 0), 0), complete: rows.every(row => row.amount != null), rows, origination_pricing: control("origination"), consulting_pricing: control("consulting") };
}
function record(options: Options, other = false): RecordRow {
  const fee = economics(options, other);
  return { id: other ? "file-b" : "file-a", source_kind: "intake", source_id: other ? "file-b" : "file-a", profile_id: other ? OTHER_PROFILE : PROFILE, title: other ? "Example second file" : "Example fixed-fee file", label: "Example file", vertical: "mca", pipeline_status: options.issued ? "term_sheet_provided" : "in_underwriting", approved_amount: 300_000, accepted_amount: options.noAccepted || options.unavailable ? null : fee.basis_amount, requested_amount: options.requestedAmount ?? null, forecast_fee_points: options.percent ? 5 : null, forecast_consulting_fee: options.zero ? 0 : 500, estimated_close_date: null, funded_amount: null, qc_fee_cap_percent: options.cap ?? null, qc_fee_review_required: options.cap != null, qc_fee_review_reason: options.cap == null ? null : "Review this recorded fee against the configured program cap.", fee_label: "Origination fee", fee_economics: fee, forecast_earnings: fee.total_amount, ...("projectedAmount" in options ? {projected_fee_economics: {...calculateEconomics(fee.rows, options.projectedAmount ?? null, fee.budget_revision), amount_basis: options.projectedBasis ?? "requested_amount", currency: options.projectedCurrency === undefined ? "USD" : options.projectedCurrency}} : {}), intake_id: other ? "file-b" : "file-a", ref: "QC-SAMPLE", vertical_label: "Working capital", origin: "console", origin_label: "House desk", stage: {key:"in_underwriting",label:"In underwriting",index:2,total:5,family:"working"}, program_tags: [], health: "On track", health_tone: "ok", document_progress: {docs_uploaded:1,docs_total:1,signatures_uploaded:0,signatures_total:0}, closing_milestone: {date:"2026-01-01",label:"Planned funding",source:"saved_plan",is_actual:false,status:"planned",edit_action:"edit_plan"} };
}

test.beforeAll(async () => {
  const root = process.cwd(), require = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(require.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const directory = await mkdtemp(path.join(os.tmpdir(), "qc-deal-economics-"));
  execFileSync(process.execPath, [require.resolve("tailwindcss/lib/cli.js"), "-i", "src/app/globals.css", "-o", path.join(directory, "globals.css")], { cwd: root, stdio: "ignore" });
  const names = [...(await readFile(path.join(root, "src/hooks/useApi.ts"), "utf8")).matchAll(/export (?:async )?(?:function|const|class) (\w+)/g)].map(match => match[1]);
  const mocks: Record<string, string> = {
    "@/hooks/useApi": `import{useMutation,useQueryClient}from'@tanstack/react-query';import{useSyncExternalStore}from'react';const call=(...args)=>window.fixtureApi(...args);const subscribe=fn=>{window.addEventListener('fixture-actor',fn);return()=>window.removeEventListener('fixture-actor',fn)};${names.map(name => name === "useAuthedApi" ? "export const useAuthedApi=()=>call;" : name === "useCurrentUser" ? "export const useCurrentUser=()=>{const data=useSyncExternalStore(subscribe,()=>window.fixtureActor);return{data,authReady:true,authScope:data.scope}};" : name === "useDevUser" ? "export const useDevUser=()=>null;" : name === "useUpdateOperatorFileEconomics" ? "export const useUpdateOperatorFileEconomics=()=>{const client=useQueryClient();return useMutation({mutationFn:({sourceKind,sourceId,body})=>call('/operator-files/'+sourceKind+'/'+sourceId+'/economics',{method:'PATCH',body:JSON.stringify(body)}),onSuccess:result=>client.invalidateQueries({queryKey:['payments','summary',result.profile_id]})})};" : `export const ${name}=()=>({data:null,isLoading:false,isPending:false});`).join("\n")}`,
    "next/link": "export default function Link({href,children,...props}){return <a href={href} {...props}>{children}</a>}",
    "next/navigation": "export const useRouter=()=>({push:()=>{}});export const useParams=()=>({});export const usePathname=()=>'/synthetic';export const useSearchParams=()=>new URLSearchParams();",
  };
  await esbuild.build({ stdin: { resolveDir: root, loader: "tsx", contents: `
import React,{useState}from'react';import{createRoot}from'react-dom/client';import{QueryClient,QueryClientProvider}from'@tanstack/react-query';
import{SessionActivityProvider,useSessionActivity}from'@/components/shell/SessionActivityProvider';import{FileEconomicsDrawer}from'@/components/operator/FileEconomicsDrawer';import{FileFeeEconomics}from'@/components/operator/FileFeeEconomics';import{WorkingFeeDrawer}from'@/components/operator/WorkingFeeEditor';import{UnifiedFilesTable,UnifiedFileSummaryCard}from'@/components/operator/UnifiedOperator';import{PipelineEconomicsStrip}from'@/components/operator/PipelineEconomicsStrip';import{ConfirmationProvider}from'@/components/design-system/ConfirmationProvider';import{api}from'@/lib/api';import'@/app/globals.css';import'@/app/app-extras.css';
const client=new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}});window.fixtureApi=(p,o={})=>api(p,{...o,authToken:'synthetic-staff-token'});
function Alerts(){const{items}=useSessionActivity();return <aside aria-label='Session alerts'>{items.map(item=><article key={item.id}><strong>{item.title}</strong><p>{item.body}</p></article>)}</aside>}function App(){const[row,setRow]=useState(window.fixtureRows[0]),[open,setOpen]=useState(!location.search.includes('cell'));window.fixtureSwitchFile=()=>setRow(window.fixtureRows[1]);window.fixtureReopen=()=>setOpen(true);window.fixtureApprovedChange=()=>setRow(value=>({...value,approved_amount:900000}));return <main className='app' style={{display:'block',padding:16}}><button onClick={()=>setOpen(true)}>Open economics</button><section aria-label='Pipeline fee economics' style={{width:location.search.includes('table')?'100%':'min(360px,100%)',marginTop:16,padding:12,border:'1px solid var(--line)'}}>{location.search.includes('table')?<><PipelineEconomicsStrip rows={[row]}/><UnifiedFilesTable rows={[row]} onLinkBucketIntake={()=>window.fixtureLinked++} onEditEconomics={()=>setOpen(true)}/></>:location.search.includes('card')?<UnifiedFileSummaryCard row={row} onLinkBucketIntake={()=>window.fixtureLinked++} onEditEconomics={()=>setOpen(true)}/>:<FileFeeEconomics row={row} name={row.title} onEdit={()=>setOpen(true)}/>}</section><Alerts/>{location.search.includes('standalone')?<WorkingFeeDrawer open={open} profileId={row.profile_id} onClose={()=>setOpen(false)}/>:<FileEconomicsDrawer open={open} row={row} onClose={()=>setOpen(false)} onSaved={result=>{window.fixtureSaved.push(result);setRow(value=>({...value,...result}))}}/>}</main>}
createRoot(document.getElementById('root')).render(<QueryClientProvider client={client}><SessionActivityProvider><ConfirmationProvider><App/></ConfirmationProvider></SessionActivityProvider></QueryClientProvider>);
` }, outfile: path.join(directory, "app.js"), bundle: true, platform: "browser", format: "iife", jsx: "automatic", nodePaths: [path.join(root, "node_modules")], alias: { "@/app/globals.css": path.join(directory, "globals.css"), "@": path.join(root, "src") }, define: { "process.env": JSON.stringify({ NODE_ENV: "development", NEXT_PUBLIC_API_URL: ORIGIN }) }, loader: { ".module.css": "local-css" }, logLevel: "silent", plugins: [{ name: "synthetic-hooks", setup(build: { onResolve: (o: { filter: RegExp }, cb: (a: { path: string }) => unknown) => void; onLoad: (o: { filter: RegExp; namespace: string }, cb: (a: { path: string }) => unknown) => void }) { build.onResolve({ filter: /.*/ }, a => a.path in mocks ? { path: a.path, namespace: "synthetic" } : undefined); build.onLoad({ filter: /.*/, namespace: "synthetic" }, a => ({ contents: mocks[a.path], loader: "tsx", resolveDir: root })); } }] });
  [script, css] = await Promise.all([readFile(path.join(directory, "app.js")), readFile(path.join(directory, "app.css"))]);
});

type Observed = { path: string; method: string; body?: Record<string, unknown> };
async function fixture(page: Page, options: Options = {}) {
  const records = [record(options), record({}, true)], requests: Observed[] = [], errors: string[] = [];
  const programs = new Map([[PROFILE, [options.privateProgram ? "private_funding" : "general_working_capital"]], [OTHER_PROFILE, ["general_working_capital"]]]);
  const names: Record<string, string> = { general_working_capital: "General working capital", private_funding: "Private funding", small_business_fast_working_capital: "Quidity 2 Yrs Working Capital Loan" };
  const readiness = (profile: string) => ({ profile_id: profile, selection_mode: "manual", selection_signature: "a".repeat(64), selections: (programs.get(profile) ?? []).map(key => ({ id: key, program_key: key, program_name: names[key], playbook_id: "criteria-" + key, playbook_version: 1, source: "staff_manual" })), candidates: Object.keys(names).map(key => ({ program_key: key, program_name: names[key], playbook_id: "criteria-" + key, playbook_version: 1, eligible: true, recommendation_status: "recommended", fit_score: 100, priority: 1, reasons: ["Synthetic published criteria"] })), requirements: [], programs: [], evidence_policies: [], available_evidence_files: [], automation: {} });
  if(options.virtualDefault){records[0].fee_economics=calculateEconomics(records[0].fee_economics.rows.map(row=>({...row,value:row.category==="origination"?null:0})),100000,7);}
  const pricingRead = (current: RecordRow) => ({ fee_economics: current.fee_economics, ...(current.projected_fee_economics ? {projected_fee_economics: {...calculateEconomics(current.fee_economics.rows, (current.projected_fee_economics as Record<string, unknown>).basis_amount as number | null, current.fee_economics.budget_revision),amount_basis:(current.projected_fee_economics as Record<string, unknown>).amount_basis,currency:(current.projected_fee_economics as Record<string, unknown>).currency}} : {}), ...(options.virtualDefault?{projected_fee_economics:{...calculateEconomics(current.fee_economics.rows.map(row=>({...row,method:row.category==="origination"?"percent":"fixed",value:row.category==="origination"?4:0})),200000,7),amount_basis:"requested_amount"}}:{}), default_origination_percent: programs.get(current.profile_id)?.includes("private_funding") ? 6.5 : 4, default_program_key: programs.get(current.profile_id)?.[0] ?? null, qc_fee_cap_percent: programs.get(current.profile_id)?.includes("small_business_fast_working_capital") ? 4 : current.qc_fee_cap_percent });
  if (options.cell && !["table", "card"].includes(options.cell)) {
    const current = records[0];
    const rows = current.fee_economics.rows.map(row => options.cell === "unavailable" ? { ...row, value: null } : options.cell === "zero" ? { ...row, value: 0 } : row.category === "consulting" ? { ...row, method: "percent" as const, value: 1.5 } : row);
    current.fee_economics = calculateEconomics(rows, current.accepted_amount, 7);
    current.forecast_earnings = current.fee_economics.total_amount;
    current.forecast_origination_earnings = current.fee_economics.origination_amount;
    current.forecast_consulting_earnings = current.fee_economics.consulting_amount;
    if (options.cell === "unavailable") { current.forecast_fee_points = 99; current.forecast_consulting_fee = 9000; }
    if (options.cell === "proposal") { current.accepted_amount = null; current.fee_economics.amount_basis = "proposal_amount"; current.forecast_earnings = null; current.forecast_origination_earnings = null; current.forecast_consulting_earnings = null; }
  }
  let release: (() => void) | undefined, releaseRead: (() => void) | undefined, completed = 0;
  const gate = options.holdPatch ? new Promise<void>(resolve => { release = resolve; }) : null;
  const readGate = options.holdRead ? new Promise<void>(resolve => { releaseRead = resolve; }) : null;
  const allocations = new Map<string, Record<string, unknown>>();
  if (options.noWaiver) allocations.set(PROFILE, { id: "previous-waiver", version: 3, collection_mode: "split", gross_fee: 7000, client_ach_amount: 6000, origination_client_ach_amount: 5500, consulting_client_ach_amount: 500, bank_direct_amount: 0, external_amount: 0, deferred_amount: 0, waived_amount: 1000, unallocated_amount: 0, is_balanced: true, is_current: true, updated_at: "2026-12-03T15:00:00Z" });
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", async route => {
    const request = route.request(), url = new URL(request.url()); expect(url.origin).toBe(ORIGIN);
    if (!url.pathname.startsWith("/api/v1/")) return route.fulfill(url.pathname === "/app.js" ? { contentType: "text/javascript", body: script } : url.pathname === "/app.css" ? { contentType: "text/css", body: css } : { contentType: "text/html", body: `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script>window.fixtureRows=${JSON.stringify(options.bucket ? [{...records[0],source_kind:"bucket",source_id:"bucket-a",profile_id:null,fee_economics:null,projected_fee_economics:null,forecast_earnings:null,forecast_fee_points:null,forecast_consulting_fee:null,intake_id:null,closing_milestone:null},records[1]] : options.profileless ? [{ ...records[0], profile_id: null }, records[1]] : records)};window.fixtureSaved=[];window.fixtureLinked=0;window.fixtureOpened=[];window.open=url=>{window.fixtureOpened.push(url);return null};window.fixtureActor={id:'synthetic-staff',role:'super_admin',scope:'clerk:synthetic:session'};window.fixtureActorChange=change=>{window.fixtureActor={...window.fixtureActor,...change};window.dispatchEvent(new Event('fixture-actor'))};</script><script src="/app.js"></script></body></html>` });
    expect(request.headers().authorization).toBe("Bearer synthetic-staff-token");
    const p = url.pathname.slice(7), method = request.method(), body = method === "GET" ? undefined : request.postDataJSON(); requests.push({ path: p, method, ...(body ? { body } : {}) });
    const current = records[p.includes(OTHER_PROFILE) || p.includes("file-b") ? 1 : 0];
    if (method === "POST" && p === "/application-profiles/resolve") return route.fulfill({ json: { id: PROFILE, intake_id: "file-a" } });
    if (method === "GET" && p.endsWith("/program-readiness")) return route.fulfill({ json: readiness(current.profile_id) });
    if (method === "PATCH" && p.endsWith("/programs")) {
      expect(body.expected_selection_signature).toBe("a".repeat(64)); programs.set(current.profile_id, body.program_keys);
      current.fee_economics.rows = current.fee_economics.rows.map(row => row.category === "origination" && row.origin === "program_default" ? { ...row, value: body.program_keys.includes("private_funding") ? 6.5 : 4 } : row);
      current.fee_economics = calculateEconomics(current.fee_economics.rows, current.fee_economics.basis_amount, current.fee_economics.budget_revision + 1);
      return route.fulfill({ json: readiness(current.profile_id) });
    }
    if (p.endsWith("/fee-pricing")) {
      if (method === "GET") {
        const actor = await page.evaluate(() => (window as unknown as { fixtureActor: { id: string } }).fixtureActor.id);
        if (actor === "staff-two") return route.fulfill({ status: 403, json: { detail: "File pricing access denied." } });
        const result = structuredClone(pricingRead(current));
        if (readGate && requests.filter(row => row.method === "GET" && row.path.endsWith("/fee-pricing")).length === 1) await readGate;
        return route.fulfill({ json: result }).catch(() => { /* Scope changes cancel obsolete reads. */ });
      }
      expect(method).toBe("PATCH");
      if (gate) await gate;
      if (options.conflict) return route.fulfill({ status: 409, json: { detail: "Fee budget changed in another session. Reload before saving." } });
      if (options.atomic) return route.fulfill({ status: 409, json: { detail: { code: "fee_pricing_requires_atomic_principal", message: "These fees change the target-net loan principal. Open Closing costs and use Save budget and loan to apply the fee and principal together.", action: "open_deal_budget" } } });
      expect(body).not.toHaveProperty("accepted_amount"); expect(body).not.toHaveProperty("estimated_close_date"); expect(body).not.toHaveProperty("funded_amount"); expect(body).not.toHaveProperty("forecast_fee_points");
      expect(body.expected_budget_revision).toBe(current.fee_economics.budget_revision);
      const pricing = body as { origination?: { row_id?: string; method: "fixed" | "percent"; value: number | null }; consulting?: { row_id?: string; method: "fixed" | "percent"; value: number | null } };
      const rows = current.fee_economics.rows.map(row => { const next = row.category === "origination" ? pricing.origination : pricing.consulting; return next && (!next.row_id || next.row_id === row.id) ? { ...row, method: next.method, value: next.value, origin: "manual" } : row; });
      current.fee_economics = { ...calculateEconomics(rows, current.fee_economics.basis_amount, current.fee_economics.budget_revision + 1), pricing_loan_amount: current.fee_economics.pricing_loan_amount }; completed++;
      return route.fulfill({ json: pricingRead(current) }).catch(() => { /* Scope changes abort held saves. */ });
    }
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
  await page.goto(ORIGIN + (options.cell ? "/?cell="+options.cell : options.standalone ? "/?standalone" : "/")); await expect(options.cell ? page.getByRole("region", { name: "Pipeline fee economics", exact: true }) : options.standalone ? page.getByRole("dialog", { name: "Edit working fees", exact: true }) : drawer(page)).toBeVisible();
  return { requests, errors, release: () => release?.(), releaseRead: () => releaseRead?.(), completed: () => completed, records };
}
const drawer = (page: Page) => page.getByRole("dialog", { name: "Edit deal economics", exact: true });
const writes = (f: Awaited<ReturnType<typeof fixture>>) => f.requests.filter(row => row.method !== "GET");
const forecast = (page: Page) => drawer(page).getByLabel("Deal economics summary", { exact: true });
const value = (page: Page, category = "Origination") => drawer(page).getByRole("region", { name: `${category} fee`, exact: true }).getByRole("spinbutton");
const method = (page: Page, category = "Origination") => ({ selectOption: (choice: string) => drawer(page).getByRole("group", { name: `${category} fee method`, exact: true }).getByRole("button", { name: choice === "percent" ? "Percentage" : "Flat fee", exact: true }).click() });
const save = (page: Page) => drawer(page).getByRole("button", { name: "Save working fees", exact: true });
async function collection(page: Page) { await drawer(page).getByRole("tab", { name: "Collection", exact: true }).click(); return drawer(page).getByRole("region", { name: "How will QC receive these fees?", exact: true }); }

test("fixed canonical fees show one compact forecast, with collection kept on its own tab", async ({ page }, info) => {
  const f = await fixture(page); await expect(drawer(page).getByRole("tab", { name: "Earnings", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(forecast(page)).toContainText("$7,000"); await expect(value(page)).toHaveValue("6500"); await expect(value(page, "Consulting")).toHaveValue("500");
  await expect(forecast(page)).toContainText("$100,000"); await expect(drawer(page).getByRole("radiogroup", { name: "Fee payment source" })).toHaveCount(0);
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
  expect(writes(f)[0].body).toMatchObject({ expected_budget_revision: 7, origination: { row_id: ORIGINATION, method: "percent", value: 5 }, consulting: { row_id: CONSULTING, method: "percent", value: 1 } });
  await expect.poll(() => f.records[0].fee_economics.budget_revision).toBe(8); expect(f.records[0].fee_economics.rows).toHaveLength(2); expect(f.errors).toEqual([]);
});

test("MCA pricing above the former default saves projected fees without unrelated workflow writes", async ({ page }) => {
  const f = await fixture(page, { percent: true, projectedAmount: 200000 }); await expect(value(page)).toHaveValue("5"); await expect(forecast(page)).toContainText("$10,500");
  await value(page).fill("6"); await expect(forecast(page)).toContainText("$12,500"); await save(page).click(); await expect.poll(() => writes(f).length).toBe(1);
  expect(writes(f)[0].body).toEqual({ expected_budget_revision: 7, origination: {row_id: ORIGINATION, method: "percent", value: 6} });
  await expect(drawer(page).getByRole("spinbutton", {name:"Accepted amount",exact:true})).toHaveCount(0); await expect(drawer(page).getByLabel("Expected closing date")).toHaveCount(0);
  expect(f.records[0].accepted_amount).toBe(100000); expect(f.errors).toEqual([]);
});

test("an explicitly configured cap preserves the historical fee for review and blocks new excess pricing", async ({ page }) => {
  const f = await fixture(page, { cap: 2 }); await expect(value(page)).toHaveValue("6500"); await expect(forecast(page)).toContainText("$7,000"); await expect(drawer(page)).toContainText("Configured program limit: 2%");
  await value(page).fill("2000.01"); await expect(save(page)).toBeDisabled(); await value(page).fill("2000"); await expect(save(page)).toBeEnabled();
  await method(page).selectOption("percent"); await value(page).fill("2.01"); await expect(save(page)).toBeDisabled(); await value(page).fill("2"); await expect(save(page)).toBeEnabled(); expect(writes(f)).toEqual([]); expect(f.errors).toEqual([]);
});

test("a flat fee cap uses the larger gross pricing loan, not the smaller accepted earnings amount", async ({ page }) => {
  const f = await fixture(page, { cap: 2, acceptedAmount: 50_000, pricingLoanAmount: 500_000, originationValue: 6000 });
  await value(page).fill("6500"); await expect(forecast(page)).toContainText("$7,000"); await expect(save(page)).toBeEnabled();
  await save(page).click(); await expect.poll(() => writes(f).length).toBe(1); expect(writes(f)[0].body).toMatchObject({ origination: { method: "fixed", value: 6500 } }); expect(f.errors).toEqual([]);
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
  test(`${scenario} pricing stays itemized and links to workflow without metadata mutation`, async ({ page }) => {
    const f = await fixture(page, scenario === "multiple" ? { multiple: true } : { readonlyFees: true });
    const origination = value(page); if (await origination.count()) await expect(origination).toBeDisabled();
    if (scenario === "multiple") await expect(drawer(page)).toContainText("Separate origination line");
    await expect(drawer(page).getByRole("link", {name:"Open loan workflow",exact:true})).toHaveAttribute("href", "/files/file-a/workspace?tool=coverage");
    await expect(drawer(page).getByRole("spinbutton",{name:"Accepted amount",exact:true})).toHaveCount(0); await expect(drawer(page)).not.toContainText("Accepted not recorded");
    expect(writes(f)).toEqual([]); expect(f.records[0].fee_economics.rows).toHaveLength(scenario === "multiple" ? 3 : 2); expect(f.errors).toEqual([]);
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
  const f = await fixture(page, { conflict: true }); await value(page).fill("6400"); await save(page).click(); await expect(drawer(page)).toContainText("Working pricing changed"); await expect(value(page)).toHaveValue("6400"); expect(writes(f)).toHaveLength(1); expect(writes(f)[0].body).toMatchObject({ expected_budget_revision: 7, origination: { value: 6400 } }); expect(f.errors).toEqual([]);
});

test("switching files clears an unsaved fee draft and ignores a late saved acknowledgement", async ({ page }) => {
  const f = await fixture(page, { holdPatch: true }); await value(page).fill("6400"); await save(page).click(); await expect.poll(() => writes(f).length).toBe(1);
  await page.evaluate(() => (window as unknown as { fixtureSwitchFile: () => void }).fixtureSwitchFile()); await expect(value(page)).toHaveValue("1000"); await expect(forecast(page)).toContainText("$1,500");
  f.release(); await expect.poll(f.completed).toBe(1); await expect(value(page)).toHaveValue("1000"); await expect(forecast(page)).toContainText("$1,500"); expect(await page.evaluate(() => (window as unknown as { fixtureSaved: unknown[] }).fixtureSaved)).toEqual([]); expect(f.errors).toEqual([]);
});

for (const scenario of ["pricing", "unavailable", "proposal", "zero"] as const) {
  test(`pipeline ${scenario} displays canonical pricing and working projections without extra reads`, async ({ page }, info) => {
    const f = await fixture(page, { cell: scenario }), cell = page.getByRole("region", { name: "Pipeline fee economics", exact: true });
    if (scenario === "pricing") {
      await expect(cell).toContainText("$8,000"); await expect(cell).toContainText("$6,500 fixed"); await expect(cell).toContainText("1.5%"); await expect(cell.getByRole("img", { name: /Projected fee breakdown/ })).toHaveCount(1);
      await page.screenshot({ path: info.outputPath("pipeline-fee-economics.png"), fullPage: false });
    } else if (scenario === "zero") { await expect(cell).toContainText("$0"); await expect(cell.getByRole("img")).toHaveCount(0); }
    else if (scenario === "proposal") { await expect(cell).toContainText("Projected earnings"); await expect(cell.locator("strong").first()).toHaveText("$8,000"); await expect(cell.getByRole("button", { name: /Edit projected earnings/ })).toHaveAttribute("title", /Proposed amount/); }
    else { await expect(cell.locator("strong").first()).toHaveText("Not available"); await expect(cell).not.toContainText("99%"); }
    expect(await cell.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1); expect(f.requests).toEqual([]); expect(f.errors).toEqual([]);
  });
}

for (const privateProgram of [false, true]) {
  test(`${privateProgram ? "private" : "general"} program defaults are percentages with an explicit requested payout basis`, async ({ page }, info) => {
    const f = await fixture(page, { defaultPricing: true, privateProgram, noAccepted: true, requestedAmount: 200_000 });
    await expect(value(page)).toHaveValue(privateProgram ? "6.5" : "4"); await expect(drawer(page).getByRole("group", { name: "Origination fee method", exact: true }).getByRole("button", { name: "Percentage", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(forecast(page)).toContainText("Requested amount"); await expect(forecast(page)).toContainText(privateProgram ? "$13,500" : "$8,500"); await expect(drawer(page).getByRole("region", { name: "Origination fee", exact: true })).toContainText(privateProgram ? "$13,000" : "$8,000");
    await expect(save(page)).toBeDisabled(); expect(writes(f)).toEqual([]); await page.screenshot({ path: info.outputPath(`working-fees-${privateProgram ? "private" : "general"}.png`), fullPage: false }); expect(f.errors).toEqual([]);
  });
}

test("proposed amount precedes requested amount without treating either as accepted", async ({ page }) => {
  const f = await fixture(page, { defaultPricing: true, noAccepted: true, proposedAmount: 300_000, requestedAmount: 200_000 });
  await expect(forecast(page)).toContainText("Proposed amount"); await expect(forecast(page)).toContainText("$12,500"); await expect(drawer(page)).not.toContainText("Not recorded"); expect(writes(f)).toEqual([]); expect(f.errors).toEqual([]);
});

async function choosePrivate(page: Page, key = "Private funding", screenshot?: string) {
  await drawer(page).getByRole("button", { name: "Change funding program", exact: true }).click();
  const picker = page.getByRole("dialog", { name: "Choose funding programs", exact: true });
  await picker.getByRole("checkbox", { name: /General working capital/ }).uncheck(); await picker.getByRole("checkbox", { name: new RegExp(key) }).check();
  if (screenshot) await page.screenshot({ path: screenshot, fullPage: false });
  await picker.getByRole("button", { name: "Apply selection", exact: true }).click(); await expect(picker).toBeHidden();
}

test("the actual program picker updates untouched defaults and keeps its mutation separate from fees", async ({ page }, info) => {
  const f = await fixture(page, { defaultPricing: true }); await expect(value(page)).toHaveValue("4"); await choosePrivate(page, "Private funding", info.outputPath("working-fee-program-picker.png"));
  await expect(value(page)).toHaveValue("6.5"); await expect(forecast(page)).toContainText("$7,000"); await expect(drawer(page)).toContainText("Private funding");
  expect(writes(f)).toHaveLength(1); expect(writes(f)[0].path).toBe(`/application-profiles/${PROFILE}/programs`); expect(writes(f)[0].body).toMatchObject({ program_keys: ["private_funding"], expected_selection_signature: "a".repeat(64) });
  await expect(save(page)).toBeDisabled(); await page.screenshot({ path: info.outputPath("working-fees-program-selected.png"), fullPage: false }); expect(f.errors).toEqual([]);
});

test("changing programs retains a local fee draft and shows the new configured cap before save", async ({ page }) => {
  const f = await fixture(page, { percent: true, originationValue: 7 }); await expect(value(page)).toHaveValue("7"); await choosePrivate(page, "Quidity 2 Yrs Working Capital Loan");
  await expect(value(page)).toHaveValue("7"); await expect(drawer(page)).toContainText("configured 4%"); await value(page, "Consulting").fill("600"); await expect(save(page)).toBeDisabled();
  await drawer(page).getByRole("button", { name: "Use program default (4%)", exact: true }).click(); await expect(value(page)).toHaveValue("4"); await expect(forecast(page)).toContainText("$4,600"); await expect(save(page)).toBeEnabled(); expect(writes(f)).toHaveLength(1); expect(f.errors).toEqual([]);
});

test("null pricing stays blank until an explicit program-default preview creates a saveable draft", async ({ page }) => {
  const f = await fixture(page, { missing: true }); await expect(value(page)).toHaveValue(""); await expect(save(page)).toBeDisabled();
  await drawer(page).getByRole("button", { name: "Use program default (4%)", exact: true }).click(); await expect(value(page)).toHaveValue("4"); await expect(save(page)).toBeEnabled(); expect(writes(f)).toEqual([]);
  await save(page).click(); await expect.poll(() => writes(f).length).toBe(1); expect(writes(f)[0].body).toMatchObject({ origination: { row_id: ORIGINATION, method: "percent", value: 4 } }); expect(f.errors).toEqual([]);
});

test("issued files save working fees without sending acceptance or closing fields", async ({ page }) => {
  const f = await fixture(page, { issued: true }); await value(page).fill("6600"); await save(page).click(); await expect.poll(() => f.completed()).toBe(1);
  expect(writes(f)).toHaveLength(1); expect(writes(f)[0].path).toBe(`/application-profiles/${PROFILE}/fee-pricing`); expect(writes(f)[0].body).toEqual({ expected_budget_revision: 7, origination: { row_id: ORIGINATION, method: "fixed", value: 6600 } }); await expect(drawer(page)).toContainText("Previously issued terms"); expect(f.records[0].pipeline_status).toBe("term_sheet_provided"); expect(f.errors).toEqual([]);
});

test("profile-less files resolve only after explicit edit intent and then show canonical percentage defaults", async ({ page }) => {
  const f = await fixture(page, { profileless: true, defaultPricing: true }); expect(writes(f)).toEqual([]);
  await drawer(page).getByRole("button", { name: "Enable working fee editing", exact: true }).click(); await expect(value(page)).toHaveValue("4"); expect(writes(f)).toHaveLength(1); expect(writes(f)[0]).toMatchObject({ path: "/application-profiles/resolve", body: { source_kind: "intake", source_id: "file-a" } }); expect(f.errors).toEqual([]);
});

test("target-net principal conflicts retain the fee draft and offer the shared budget-and-loan editor", async ({ page }) => {
  const f = await fixture(page, { atomic: true }); await value(page).fill("6600"); await save(page).click(); await expect(drawer(page)).toContainText("target-net loan principal"); await expect(value(page)).toHaveValue("6600");
  await drawer(page).getByRole("button", { name: "Edit budget and shared loan", exact: true }).click(); expect(await page.evaluate(() => (window as unknown as { fixtureOpened: string[] }).fixtureOpened)).toEqual(["/files/file-a/workspace?tool=terms"]); expect(writes(f)).toHaveLength(1); expect(f.errors).toEqual([]);
});

test("the expanded working-fee drawer clears old drafts on account and role changes", async ({ page }) => {
  const f = await fixture(page, { standalone: true }), panel = page.getByRole("dialog", { name: "Edit working fees", exact: true });
  await panel.getByRole("spinbutton", { name: "Origination flat fee", exact: true }).fill("6400");
  await page.evaluate(() => (window as unknown as { fixtureActorChange: (change: object) => void }).fixtureActorChange({ id: "staff-two", scope: "clerk:second:session" }));
  await expect(panel.getByRole("spinbutton", { name: "Origination flat fee", exact: true })).toHaveCount(0); await expect(panel).toContainText("Working pricing could not be loaded");
  await page.evaluate(() => (window as unknown as { fixtureActorChange: (change: object) => void }).fixtureActorChange({ id: "synthetic-staff", scope: "clerk:synthetic:session", role: "dealer_partner" })); await expect(panel).toContainText("authorized underwriting staff");
  expect(writes(f)).toEqual([]); expect(f.errors).toEqual([]);
});

test("an old initial fee read cannot restore financial data after an expanded-drawer scope change", async ({ page }) => {
  const f = await fixture(page, { standalone: true, holdRead: true }), panel = page.getByRole("dialog", { name: "Edit working fees", exact: true });
  await expect.poll(() => f.requests.filter(row => row.path.endsWith("/fee-pricing")).length).toBe(1);
  await page.evaluate(() => (window as unknown as { fixtureActorChange: (change: object) => void }).fixtureActorChange({ id: "staff-two", scope: "clerk:second:session" })); f.releaseRead();
  await expect(panel).toContainText("Working pricing could not be loaded"); await expect(panel.getByRole("spinbutton")).toHaveCount(0); expect(writes(f)).toEqual([]); expect(f.errors).toEqual([]);
});

test("routine fee and program confirmations dismiss while their entries remain in session Alerts", async ({ page }) => {
  const f = await fixture(page, { defaultPricing: true }); await choosePrivate(page); await expect(drawer(page)).toContainText("Program updated.");
  await page.clock.install(); await page.clock.runFor(3100); await expect(drawer(page)).not.toContainText("Program updated.");
  await value(page).fill("7"); await save(page).click(); await expect(drawer(page)).toContainText("Working fees saved."); await page.clock.runFor(3100); await expect(drawer(page)).not.toContainText("Working fees saved.");
  await drawer(page).getByRole("button", { name: "Close", exact: true }).first().click();
  const alerts = page.getByRole("complementary", { name: "Session alerts", exact: true }); await expect(alerts.getByText("Working fees saved", { exact: true })).toBeVisible(); await expect(alerts.getByText("Funding program updated", { exact: true })).toBeVisible(); expect(writes(f)).toHaveLength(2); expect(f.errors).toEqual([]);
});

test("a local percentage draft and its review notice survive a program refresh and the success timer", async ({ page }) => {
  const f = await fixture(page, { percent: true }); await value(page).fill("7"); await choosePrivate(page); await expect(value(page)).toHaveValue("7");
  await expect(drawer(page)).toContainText("Your unsaved fee edits were retained"); await page.clock.install(); await page.clock.runFor(4000); await expect(drawer(page)).toContainText("Your unsaved fee edits were retained");
  await expect(save(page)).toBeEnabled(); expect(writes(f)).toHaveLength(1); expect(f.errors).toEqual([]);
});

test("a held fee save has no incidental amount or timing write path", async ({ page }) => {
  const f = await fixture(page, { percent: true, holdPatch: true, projectedAmount: 200000 }); await value(page).fill("6"); await save(page).click(); await expect.poll(() => writes(f).length).toBe(1);
  await expect(drawer(page).getByRole("button",{name:/Saving working fees/})).toBeDisabled(); await expect(drawer(page).getByLabel("Accepted amount", {exact:true})).toHaveCount(0); await expect(drawer(page).getByLabel("Expected closing date")).toHaveCount(0);
  f.release(); await expect(forecast(page)).toContainText("$12,500"); await expect(value(page)).toHaveValue("6"); expect(writes(f)).toHaveLength(1); expect(f.errors).toEqual([]);
});

test("a program-default change refreshes the cached collection authority immediately", async ({ page }) => {
  const f = await fixture(page, { defaultPricing: true }); let allocations = await collection(page); await expect(allocations.getByLabel("Expected fee components", { exact: true })).toContainText("$4,500.00");
  await drawer(page).getByRole("tab", { name: "Earnings", exact: true }).click(); await choosePrivate(page); await expect(value(page)).toHaveValue("6.5");
  allocations = await collection(page); await expect(allocations.getByLabel("Expected fee components", { exact: true })).toContainText("$7,000.00");
  expect(f.requests.filter(row => row.method === "GET" && row.path.endsWith("/payments/summary"))).toHaveLength(2); expect(writes(f)).toHaveLength(1); expect(f.errors).toEqual([]);
});


for (const view of ["table", "card"] as const) {
  test(`actual pipeline ${view} shows requested projection and opens pricing without row navigation`, async ({ page }, info) => {
    const f = await fixture(page, { cell: view, percent: true, noAccepted: true, requestedAmount: 200000, projectedAmount: 200000 });
    const area = page.getByRole("region", {name:"Pipeline fee economics",exact:true}), edit = area.getByRole("button", {name:/Edit projected earnings for Example fixed-fee file/});
    await expect(edit).toContainText("$10,500"); await expect(edit).toContainText("5%"); await expect(area).not.toContainText("Accepted not recorded");
    if (view === "table") await expect(area.getByRole("region", {name:"Pipeline value and projected earnings",exact:true})).toContainText("$10,500");
    await expect(area.getByText("Jan 1, 2026", {exact:true})).toBeVisible(); expect(f.requests).toEqual([]);
    await page.screenshot({path:info.outputPath(`projected-economics-${view}.png`),fullPage:false});
    await edit.focus(); await page.keyboard.press("Enter"); await expect(drawer(page)).toBeVisible(); await expect(forecast(page)).toContainText("$10,500"); await expect(value(page)).toHaveValue("5");
    expect(new URL(page.url()).pathname).toBe("/"); expect(writes(f)).toEqual([]); expect(f.errors).toEqual([]);
  });
}

test("an unavailable amount keeps the rate and opens the specific loan-amount workflow", async ({page}) => {
  const f = await fixture(page, {unavailable:true,projectedAmount:null}); await expect(value(page)).toHaveValue("5"); await expect(forecast(page).locator("strong").first()).toHaveText("Not available");
  await drawer(page).getByRole("button",{name:"Set loan amount",exact:true}).click(); expect(await page.evaluate(()=>(window as unknown as {fixtureOpened:string[]}).fixtureOpened)).toEqual(["/files/file-a/workspace?tool=coverage"]);
  await expect(drawer(page).getByRole("spinbutton",{name:"Accepted amount",exact:true})).toHaveCount(0); expect(writes(f)).toEqual([]); expect(f.errors).toEqual([]);
});

test("collection still uses accepted authority while current fees preview a different requested principal", async ({page}) => {
  const f = await fixture(page, {percent:true,projectedAmount:200000}); await expect(forecast(page)).toContainText("$10,500");
  const allocations = await collection(page); await expect(allocations.getByLabel("Expected fee components",{exact:true})).toContainText("$5,500.00");
  expect(writes(f)).toEqual([]); expect(f.errors).toEqual([]);
});

test("external roles have no internal economics card or edit target", async ({page}) => {
  const f = await fixture(page, {cell:"card",projectedAmount:200000}); await page.evaluate(()=>(window as unknown as {fixtureActorChange:(change:object)=>void}).fixtureActorChange({role:"broker"}));
  const area=page.getByRole("region",{name:"Pipeline fee economics",exact:true}); await expect(area.getByRole("button",{name:/Edit projected earnings/})).toHaveCount(0); await expect(area).not.toContainText("Projected earnings");
  expect(f.requests).toEqual([]); expect(writes(f)).toEqual([]); expect(f.errors).toEqual([]);
});

test("an unlinked room routes economics intent to linking a funding file instead of a disabled fee editor", async ({page})=>{
  const f=await fixture(page,{cell:"card",bucket:true}); const area=page.getByRole("region",{name:"Pipeline fee economics",exact:true});
  await expect(area).toContainText("Not available"); await expect(area).toContainText("Link a funding file"); await expect(area).not.toContainText("4%");
  await area.getByRole("button",{name:"Link funding file for Example fixed-fee file",exact:true}).click(); expect(await page.evaluate(()=>(window as unknown as {fixtureLinked:number}).fixtureLinked)).toBe(1);
  await expect(drawer(page)).toHaveCount(0); expect(f.requests).toEqual([]); expect(f.errors).toEqual([]);
});

test("a projected virtual default never becomes a saved fee control until explicitly applied", async ({page})=>{
  const f=await fixture(page,{virtualDefault:true}); await expect(value(page)).toHaveValue(""); await expect(save(page)).toBeDisabled();
  await drawer(page).getByRole("button",{name:"Use program default (4%)",exact:true}).click(); await expect(value(page)).toHaveValue("4"); await expect(forecast(page)).toContainText("$8,000"); await expect(save(page)).toBeEnabled();
  expect(f.records[0].fee_economics.origination_pricing?.value).toBeNull(); expect(writes(f)).toEqual([]); expect(f.errors).toEqual([]);
});
