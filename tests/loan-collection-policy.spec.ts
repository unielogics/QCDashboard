import { expect, test, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import path from "node:path";

const origin = "https://loan-collection-settings.test";
let script: Buffer, css: Buffer;
const today = () => {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const part = (type: string) => parts.find(value => value.type === type)!.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
};
const policy = () => ({ revision: 0, effective_from: today(), timezone: "America/New_York", reminders_enabled: false, email_enabled: true, sms_enabled: false, reminder_days_before: [1, 3], due_day_reminder: true, overdue_reminder_days: [1, 3, 7], send_hour_local: 9, late_after_days: 1, late_fee_enabled: false, late_fee_grace_days: 10, late_fee_type: "flat", late_fee_flat_cents: 0, late_fee_percent: 0, updated_at: null, updated_by_user_id: null });

test.beforeAll(async () => {
  const root = process.cwd(), resolve = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(resolve.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const hooks = await readFile(path.join(root, "src/hooks/useApi.ts"), "utf8");
  const exports = [...hooks.matchAll(/export (?:async )?(?:function|const|class) (\w+)/g)].map(([, name]) => name === "useAuthedApi" ? "export const useAuthedApi=()=>((path,options)=>api(path,{...options,retryDelaysMs:[],authToken:'synthetic-staff'}));" : `export const ${name}=()=>({});`).join("\n");
  const result = await esbuild.build({ stdin: { resolveDir: root, loader: "tsx", contents: `
    import React from 'react'; import { createRoot } from 'react-dom/client';
    import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
    import { LoanCollectionPolicy } from '@/components/loans/LoanCollectionPolicy';
    import '@/app/globals.css'; import '@/app/app-extras.css';
    const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
    const loan={id:'synthetic-facility',profile_id:'synthetic-profile',status:'current',contact:{email:'borrower@example.test',phone:'+12125550101'}};
    createRoot(document.getElementById('root')).render(<div className='app' style={{display:'block'}}><main style={{padding:16}}><QueryClientProvider client={client}><LoanCollectionPolicy loan={loan} user={{id:'synthetic-staff'}}/></QueryClientProvider></main></div>);
  ` }, outfile: "fixture.js", write: false, bundle: true, platform: "browser", jsx: "automatic", alias: { "@": path.join(root, "src") }, loader: { ".module.css": "local-css" }, define: { "process.env.NODE_ENV": '"production"', "process.env.NEXT_PUBLIC_API_URL": JSON.stringify(origin) }, plugins: [{ name: "staff-session", setup(build: { onResolve: Function; onLoad: Function }) {
    build.onResolve({ filter: /^@\/hooks\/useApi$/ }, () => ({ path: "session", namespace: "session" }));
    build.onLoad({ filter: /.*/, namespace: "session" }, () => ({ resolveDir: root, contents: "import {api} from '@/lib/api';" + exports }));
  } }] });
  script = Buffer.from(result.outputFiles.find((file: { path: string }) => file.path.endsWith(".js"))!.contents);
  css = Buffer.from(result.outputFiles.find((file: { path: string }) => file.path.endsWith(".css"))!.contents);
});

async function setup(page: Page, conflict = false, paged = false) {
  let current = policy(), waived = false;
  const writes: { path: string; body: Record<string, unknown> }[] = [];
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route(`${origin}/**`, async route => {
    const url = new URL(route.request().url()), endpoint = url.pathname;
    if (endpoint === "/") return route.fulfill({ contentType: "text/html", body: '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script>' });
    if (endpoint === "/fixture.js") return route.fulfill({ contentType: "application/javascript", body: script });
    if (endpoint === "/fixture.css") return route.fulfill({ contentType: "text/css", body: css });
    if (endpoint.endsWith("/communications/sms-consent") && route.request().method() === "GET") return route.fulfill({ json: {
      phone: "+12125550101", can_send: true, delivery_enabled: false, transactional_consented: true, marketing_consented: false,
      opted_out: false, provider_available: true, blocked_reason: null, grants: [],
    } });
    if (route.request().method() !== "GET") writes.push({ path: endpoint, body: route.request().postDataJSON() });
    if (endpoint.endsWith("/collection-policy")) {
      if (route.request().method() === "PUT") {
        if (conflict) { current = { ...current, revision: 2 }; return route.fulfill({ status: 409, json: { detail: "Another staff member changed these settings." } }); }
        const { expected_revision: revision, ...body } = route.request().postDataJSON();
        expect(revision).toBe(current.revision);
        current = { ...current, ...body, revision: revision + 1 };
      }
      return route.fulfill({ json: current });
    }
    if (endpoint.endsWith("/waive")) { waived = true; return route.fulfill({ json: { status: "waived" } }); }
    if (endpoint.endsWith("/collection-activity")) return route.fulfill({ json: {
      as_of: today(), policy: current,
      summary: { assessed_fee_cents: 2500, waived_fee_cents: waived ? 2500 : 0, outstanding_fee_cents: waived ? 0 : 2500 },
      fees: Array.from({ length: paged ? 30 : 1 }, (_, index) => ({ id: paged ? `synthetic-fee-${index + 1}` : "synthetic-fee", installment_id: "synthetic-installment", sequence: index + 1, due_date: today(), amount_cents: 2500, basis_cents: 100000, assessed_on: today(), status: waived ? "waived" : "assessed", waived_at: waived ? today() : null, waiver_reason: waived ? "Courtesy credit" : null })).slice(Number(url.searchParams.get("fee_offset") || 0), Number(url.searchParams.get("fee_offset") || 0) + 25),
      fee_count: paged ? 30 : 1,
      notifications: paged ? Array.from({ length: 30 }, (_, index) => ({ id: `notice-${index}`, installment_id: `installment-${index}`, sequence: index + 1, kind: "due", channel: "email", scheduled_on: today(), status: "sent", detail: null, created_at: today() })).slice(Number(url.searchParams.get("notification_offset") || 0), Number(url.searchParams.get("notification_offset") || 0) + 25) : [],
      notification_count: paged ? 30 : 0,
    } });
    return route.fulfill({ status: 404, json: { detail: "Unexpected fixture route" } });
  });
  await page.goto(origin);
  await expect(page.getByRole("button", { name: "Save loan settings" })).toBeVisible();
  return { writes, errors };
}

test("automation stays off until staff saves explicit loan rules", async ({ page }) => {
  const { writes, errors } = await setup(page);
  await expect(page.getByLabel("Enable automatic reminders for this loan")).not.toBeChecked();
  await expect(page.getByLabel("Assess late fees for this loan")).not.toBeChecked();
  await expect(page.getByRole("button", { name: "Save loan settings" })).toBeDisabled();
  expect(writes).toEqual([]);
  await page.getByLabel("Enable automatic reminders for this loan").check();
  await page.getByLabel("Days before due date").fill("3, 1, 3");
  await page.getByLabel("Mark late this many days").fill("5");
  await page.getByLabel("Assess late fees for this loan").check();
  await page.getByLabel("Late fee ($)", { exact: true }).fill("25.00");
  await page.getByRole("button", { name: "Save loan settings" }).click();
  await expect(page.getByRole("status")).toContainText("Loan settings saved");
  expect(writes).toHaveLength(1);
  expect(writes[0].body).toMatchObject({ expected_revision: 0, reminders_enabled: true, late_after_days: 5, late_fee_enabled: true, late_fee_flat_cents: 2500, reminder_days_before: [1, 3] });
  expect(errors).toEqual([]);
});

test("invalid reminder and fee thresholds cannot save", async ({ page }) => {
  const { writes } = await setup(page);
  await page.getByLabel("Enable automatic reminders for this loan").check();
  await page.getByLabel("Days before due date").fill("0, 1.5");
  await expect(page.getByRole("button", { name: "Save loan settings" })).toBeDisabled();
  await page.getByLabel("Days before due date").fill("1, 3");
  await page.getByLabel("Mark late this many days").fill("12");
  await page.getByLabel("Assess late fees for this loan").check();
  await page.getByLabel("Late fee ($)", { exact: true }).fill("25.00");
  await expect(page.getByText("The fee grace period must be at least", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save loan settings" })).toBeDisabled();
  expect(writes).toEqual([]);
});

test("a conflicting save preserves the staff draft for review", async ({ page }) => {
  await setup(page, true);
  await page.getByLabel("Mark late this many days").fill("8");
  await page.getByRole("button", { name: "Save loan settings" }).click();
  await expect(page.getByRole("alert")).toContainText("Another staff member");
  await expect(page.getByLabel("Mark late this many days")).toHaveValue("8");
  await expect(page.getByRole("button", { name: "Save loan settings" })).toBeDisabled();
  await page.getByRole("button", { name: "Load latest settings" }).click();
  await expect(page.getByLabel("Mark late this many days")).toHaveValue("1");
});

test("fee waiver requires a reason and refreshes the balance without a payment", async ({ page }) => {
  const { writes, errors } = await setup(page);
  await page.getByRole("button", { name: "Waive fee", exact: true }).click();
  await expect(page.getByRole("button", { name: "Confirm waiver" })).toBeDisabled();
  await page.getByLabel("Reason for waiving this fee").fill("Courtesy credit");
  await page.getByRole("button", { name: "Confirm waiver" }).click();
  await expect(page.getByText("Courtesy credit", { exact: true })).toBeVisible();
  expect(writes).toEqual([{ path: "/api/v1/servicing/loans/synthetic-facility/late-fees/synthetic-fee/waive", body: { reason: "Courtesy credit" } }]);
  expect(errors).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("fees and reminder history can be paged independently", async ({ page }) => {
  const { writes, errors } = await setup(page, false, true);
  await page.getByRole("button", { name: "Next fees" }).click();
  await expect(page.getByRole("table", { name: "Assessed late fees" })).toContainText("Installment 30");
  await expect(page.getByRole("table", { name: "Payment reminder deliveries" })).toContainText("Installment 1");
  await page.getByRole("button", { name: "Next reminders" }).click();
  await expect(page.getByRole("table", { name: "Payment reminder deliveries" })).toContainText("Installment 30");
  await expect(page.getByRole("button", { name: "Next fees" })).toBeDisabled();
  await page.getByRole("button", { name: "Previous fees" }).click();
  await expect(page.getByRole("table", { name: "Assessed late fees" })).toContainText("Installment 1");
  await expect(page.getByRole("table", { name: "Payment reminder deliveries" })).toContainText("Installment 30");
  expect(writes).toEqual([]); expect(errors).toEqual([]);
});
