import { expect, test, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import path from "node:path";

const origin = "https://loan-reminder-delivery.test";
const originalDispatch = "10000000-0000-4000-8000-000000000001";
const childDispatch = "10000000-0000-4000-8000-000000000002";
const laterDispatch = "10000000-0000-4000-8000-000000000003";
let script: Buffer, css: Buffer;

test.beforeAll(async () => {
  const root = process.cwd(), resolve = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(resolve.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const result = await esbuild.build({ stdin: { resolveDir: root, loader: "tsx", contents: `
    import React from'react';import{createRoot}from'react-dom/client';import{QueryClient,QueryClientProvider,useQuery}from'@tanstack/react-query';
    import{LoanReminderDeliveries}from'@/components/loans/LoanReminderDeliveries';import{useAuthedApi}from'@/hooks/useApi';
    import'@/app/globals.css';import'@/app/app-extras.css';
    const cache=new QueryClient({defaultOptions:{queries:{retry:false}}});
    const loan={id:'loan-a',profile_id:'profile-a',borrower_name:'Taylor Borrower',file:{href:'/files/intake-a'},contact:{email:'borrower@example.test',phone:'+12125550101'}};
    function Fixture(){const request=useAuthedApi();const activity=useQuery({queryKey:['loan-collection-activity','staff-a','loan-a',0,0],queryFn:()=>request('/servicing/loans/loan-a/collection-activity')});
      return <div className='app' style={{display:'block',padding:16}}>{activity.data&&<LoanReminderDeliveries loan={loan} user={{id:'staff-a'}}activity={activity.data}page={0}onPage={()=>{}}onRefresh={()=>activity.refetch()}/>}</div>}
    createRoot(document.getElementById('root')).render(<QueryClientProvider client={cache}><Fixture/></QueryClientProvider>);
  ` }, write: false, outdir: "fixture", bundle: true, format: "iife", platform: "browser", jsx: "automatic", alias: { "@": path.join(root, "src") }, loader: { ".module.css": "local-css" },
    define: { "process.env.NODE_ENV": '"development"', "process.env.NEXT_PUBLIC_API_URL": JSON.stringify(origin) },
    plugins: [{ name: "staff-session", setup(build: { onResolve: Function; onLoad: Function }) {
      build.onResolve({ filter: /^@\/hooks\/useApi$/ }, () => ({ path: "api", namespace: "qa" }));
      build.onLoad({ filter: /.*/, namespace: "qa" }, () => ({ resolveDir: root, contents: "import{api}from'@/lib/api';const request=(p,o)=>api(p,{...o,retryDelaysMs:[],authToken:'synthetic-staff'});export const useAuthedApi=()=>request;" }));
    } }],
  });
  script = Buffer.from(result.outputFiles.find((file: { path: string }) => file.path.endsWith(".js"))!.contents);
  css = Buffer.from(result.outputFiles.find((file: { path: string }) => file.path.endsWith(".css"))!.contents);
});

type Scenario = "sms-failure" | "email-failure" | "unknown-accepted" | "missing-claim" | "changed-dispatch" | "older-recovery" | "consent" | "legacy" | "recipient-changed" | "queued" | "recovery-failed";
async function setup(page: Page, scenario: Scenario = "sms-failure") {
  const posts: { path: string; body: Record<string, string> }[] = [], recoveries: string[] = [], captures: Record<string, unknown>[] = [], errors: string[] = [];
  let consented = scenario !== "consent";
  const sms = () => ({ phone: "+12125550101", can_send: consented, transactional_consented: consented, delivery_enabled: false, marketing_consented: false,
    provider_available: true, opted_out: false, blocked_reason: consented ? null : "Transactional text consent is required.", grants: [], direct_client_contact_suppressed: false });
  const failed = { status: "failed", label: "Couldn’t deliver", reason: "The provider rejected this delivery.", action: "retry", can_retry: true };
  const delivered = { status: "delivered", label: "Delivered", reason: null, action: "none", can_retry: false };
  let entry: Record<string, any> = {
    id: "notice-a", profile_id: "profile-a", installment_id: "installment-a", sequence: 1, kind: "overdue", channel: scenario === "email-failure" ? "email" : "sms",
    scheduled_on: "2026-12-02", status: "failed", detail: "Provider rejected delivery", created_at: "2026-12-02T14:00:00Z",
    recipient: scenario === "email-failure" ? "borrower@example.test" : "+12125550101", subject: "Late-payment notice", body: "Your loan payment remains outstanding.",
    dispatch_id: originalDispatch, dispatch_key: "10000000-0000-4000-8000-000000000010", delivery: failed,
    attempts: [{ id: originalDispatch, created_at: "2026-12-02T14:00:00Z", status: "failed", detail: "Provider rejected delivery", provider_message_id: "provider-1", delivery: failed }],
  };
  if (scenario === "consent") entry.delivery = { status: "blocked", label: "Cannot send yet", reason: "Transactional text consent is required.", action: "resolve_consent", can_retry: false };
  if (scenario === "legacy") entry = { ...entry, dispatch_id: null, dispatch_key: null, recipient: null, body: null, attempts: [], delivery: { status: "failed", label: "Cannot retry saved notice", reason: "This saved notice has no retained recipient or message. Contact support to review it.", action: "contact_support", can_retry: false } };
  if (scenario === "recipient-changed") entry.delivery = { status: "blocked", label: "Recipient changed", reason: "The file contact changed after this notice was prepared. Review the current contact before continuing.", action: "review_contact", can_retry: false };
  if (scenario === "queued") entry.delivery = { status: "queued", label: "Sending…", reason: "The provider handoff is pending.", action: "refresh", can_retry: false };
  const activity = () => ({ as_of: "2026-12-02", policy: { sms_enabled: entry.channel === "sms" }, summary: {}, fees: [], notifications: [entry], notification_count: 1 });
  const deliveredEntry = (id = childDispatch, key?: string) => ({ ...entry, status: "delivered", dispatch_id: id, dispatch_key: key || entry.dispatch_key, delivery: delivered,
    attempts: [...entry.attempts, { id, created_at: "2026-12-02T15:00:00Z", status: "delivered", provider_message_id: "provider-2", delivery: delivered, retry_of_dispatch_id: originalDispatch }] });
  page.on("pageerror", error => errors.push(error.message));
  await page.route(`${origin}/**`, async route => {
    const request = route.request(), endpoint = new URL(request.url()).pathname;
    if (endpoint === "/") return route.fulfill({ contentType: "text/html", body: '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script>' });
    if (endpoint === "/fixture.js") return route.fulfill({ contentType: "text/javascript", body: script });
    if (endpoint === "/fixture.css") return route.fulfill({ contentType: "text/css", body: css });
    if (endpoint.endsWith("/communications/sms-consent")) {
      if (request.method() === "POST") { captures.push(request.postDataJSON()); consented = true; entry = { ...entry, delivery: failed }; }
      return route.fulfill({ json: sms() });
    }
    if (endpoint.endsWith("/communications/sms-disclosure")) return route.fulfill({ json: { version: "test-v1", brand: "Qualified Commercial", transactional: "Application and account messages.", marketing: "Optional marketing messages.", legal: "Consent to the terms and privacy policy.", terms_url: "https://example.test/terms", privacy_url: "https://example.test/privacy" } });
    if (endpoint.endsWith("/collection-activity")) return route.fulfill({ json: activity() });
    if (endpoint.endsWith("/collection-notifications/notice-a/retry")) {
      posts.push({ path: endpoint, body: request.postDataJSON() });
      if (scenario === "missing-claim" && posts.length === 1) return route.abort("connectionreset");
      if (scenario === "changed-dispatch") { entry = deliveredEntry(laterDispatch); return route.fulfill({ status: 409, json: { detail: "This notice already has a later delivery attempt." } }); }
      if (scenario === "older-recovery") { entry = deliveredEntry(laterDispatch); return route.abort("connectionreset"); }
      if (scenario === "unknown-accepted" || scenario === "recovery-failed") return route.abort("connectionreset");
      entry = deliveredEntry(childDispatch, request.postDataJSON().idempotency_key);
      return route.fulfill({ json: { notification: entry, dispatch_id: childDispatch, delivery: delivered } });
    }
    if (endpoint.includes("/collection-notifications/deliveries/")) {
      recoveries.push(endpoint.split("/").at(-1)!);
      if (scenario === "missing-claim" || scenario === "changed-dispatch") return route.fulfill({ status: 404, json: { detail: "Delivery request not found." } });
      if (scenario === "recovery-failed") return route.fulfill({ status: 503, json: { detail: "Delivery status is temporarily unavailable." } });
      if (scenario === "older-recovery") return route.fulfill({ json: { notification: entry, dispatch_id: childDispatch, delivery: { ...failed, can_retry: false, action: "refresh" } } });
      entry = deliveredEntry(childDispatch, endpoint.split("/").at(-1));
      return route.fulfill({ json: { notification: entry, dispatch_id: childDispatch, delivery: delivered } });
    }
    throw new Error("Unexpected reminder fixture request: " + endpoint);
  });
  await page.goto(origin);
  await expect(page.getByRole("table", { name: "Payment reminder deliveries" })).toBeVisible();
  const row = page.getByRole("table", { name: "Payment reminder deliveries" }).getByRole("row").filter({ hasText: "Installment 1" });
  return { posts, recoveries, captures, errors, row };
}

for (const channel of ["sms", "email"] as const) test(`${channel} reminder retries reuse the shared delivery control and prevent duplicate clicks`, async ({ page }) => {
  const result = await setup(page, channel === "sms" ? "sms-failure" : "email-failure");
  const retry = result.row.getByRole("button", { name: "Retry send", exact: true });
  await expect(retry).toBeEnabled();
  await retry.evaluate(element => { (element as HTMLButtonElement).click(); (element as HTMLButtonElement).click(); });
  await expect(result.row.getByText("Delivered", { exact: true }).first()).toBeVisible();
  await expect(result.row.getByRole("button", { name: "Retry send", exact: true })).toHaveCount(0);
  expect(result.posts).toHaveLength(1);
  expect(result.posts[0].body.expected_dispatch_id).toBe(originalDispatch);
  expect(result.posts[0].body.idempotency_key).toMatch(/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i);
  expect(result.captures).toEqual([]); expect(result.errors).toEqual([]);
});

test("an uncertain reminder retry survives reload and only checks the same request key", async ({ page }) => {
  const result = await setup(page, "unknown-accepted");
  await result.row.getByRole("button", { name: "Retry send", exact: true }).click();
  await expect(result.row.getByText("Delivery unconfirmed", { exact: true })).toBeVisible();
  await expect(result.row.getByRole("button", { name: "Retry send", exact: true })).toHaveCount(0);
  const key = result.posts[0].body.idempotency_key;
  await page.reload();
  await expect(result.row.getByText("Delivery unconfirmed", { exact: true })).toBeVisible();
  await result.row.getByRole("button", { name: "Check delivery status", exact: true }).click();
  await expect(result.row.getByText("Delivered", { exact: true }).first()).toBeVisible();
  expect(result.posts).toHaveLength(1); expect(result.recoveries).toEqual([key]); expect(result.errors).toEqual([]);
});

test("a confirmed missing request can explicitly replay the same key after fresh server authorization", async ({ page }) => {
  const result = await setup(page, "missing-claim");
  await result.row.getByRole("button", { name: "Retry send", exact: true }).click();
  await result.row.getByRole("button", { name: "Check delivery status", exact: true }).click();
  await expect(result.row.getByText("The retry was not recorded. You can try again.", { exact: true })).toBeVisible();
  await result.row.getByRole("button", { name: "Retry send", exact: true }).click();
  await expect(result.row.getByText("Delivered", { exact: true }).first()).toBeVisible();
  expect(result.posts).toHaveLength(2); expect(result.posts[0].body).toEqual(result.posts[1].body);
  expect(result.recoveries).toEqual([result.posts[0].body.idempotency_key]); expect(result.errors).toEqual([]);
});

test("a stale retry follows another staff member's newer authoritative delivery", async ({ page }) => {
  const result = await setup(page, "changed-dispatch");
  await result.row.getByRole("button", { name: "Retry send", exact: true }).click();
  await result.row.getByRole("button", { name: "Check delivery status", exact: true }).click();
  await expect(result.row.getByText("Delivered", { exact: true }).first()).toBeVisible();
  await expect(result.row.getByRole("button", { name: "Retry send", exact: true })).toHaveCount(0);
  expect(result.posts).toHaveLength(1); expect(result.errors).toEqual([]);
});

test("recovery of an older key cannot replace a newer attempt's delivered status", async ({ page }) => {
  const result = await setup(page, "older-recovery");
  await result.row.getByRole("button", { name: "Retry send", exact: true }).click();
  await result.row.getByRole("button", { name: "Check delivery status", exact: true }).click();
  await expect(result.row.getByText("Delivered", { exact: true }).first()).toBeVisible();
  await expect(result.row.getByText("Couldn’t deliver", { exact: true }).first()).not.toBeVisible();
  expect(result.posts).toHaveLength(1); expect(result.errors).toEqual([]);
});

test("blocked reminder consent opens the actual shared consent workflow without sending or enabling automation", async ({ page }) => {
  const result = await setup(page, "consent");
  await expect(result.row.getByRole("button", { name: "Retry send", exact: true })).toHaveCount(0);
  expect(result.posts).toEqual([]); expect(result.captures).toEqual([]);
  await result.row.getByRole("button", { name: "Review consent", exact: true }).click();
  const consent = page.getByRole("region", { name: "Text consent", exact: true });
  await expect(consent).toBeVisible();
  await consent.getByRole("button", { name: "Record consent given by phone", exact: true }).click();
  await consent.getByRole("checkbox", { name: "Application messages", exact: false }).check();
  await consent.getByRole("checkbox", { name: "Terms and privacy accepted", exact: false }).check();
  await consent.getByRole("button", { name: "Record consent", exact: true }).click();
  await expect(consent.getByText("Text consent recorded.", { exact: true })).toBeVisible();
  await expect(result.row.getByRole("button", { name: "Retry send", exact: true })).toBeEnabled();
  expect(result.posts).toEqual([]);
  expect(result.captures).toEqual([{ phone: "+12125550101", transactional: true, marketing: false, accepted_legal: true, consenter_name: "Taylor Borrower", method: "rep_attested" }]);
  expect(result.errors).toEqual([]);
});

test("legacy notices and changed recipients have clear nonretryable explanations", async ({ page }) => {
  let result = await setup(page, "legacy");
  await expect(result.row.getByText(/no retained recipient or message/)).toBeVisible();
  await expect(result.row.getByRole("button", { name: "Retry send", exact: true })).toHaveCount(0);
  expect(result.posts).toEqual([]);
  await page.unroute(`${origin}/**`);
  result = await setup(page, "recipient-changed");
  await expect(result.row.getByText(/file contact changed/)).toBeVisible();
  await expect(result.row.getByRole("link", { name: "Review contact", exact: true })).toHaveAttribute("href", "/files/intake-a");
  await expect(result.row.getByRole("button", { name: "Retry send", exact: true })).toHaveCount(0);
  expect(result.posts).toEqual([]); expect(result.errors).toEqual([]);
});

test("queued notices offer a status check without a new send", async ({ page }) => {
  const result = await setup(page, "queued");
  await expect(result.row.getByRole("button", { name: "Retry send", exact: true })).toHaveCount(0);
  await result.row.getByRole("button", { name: "Check delivery status", exact: true }).click();
  await expect(result.row.getByText("Delivered", { exact: true }).first()).toBeVisible();
  expect(result.posts).toEqual([]); expect(result.errors).toEqual([]);
});

test("failed recovery stays read-only and keeps the original attempt key", async ({ page }) => {
  const result = await setup(page, "recovery-failed");
  await result.row.getByRole("button", { name: "Retry send", exact: true }).click();
  await result.row.getByRole("button", { name: "Check delivery status", exact: true }).click();
  await expect(result.row.getByRole("alert")).toContainText("Delivery status is temporarily unavailable.");
  await expect(result.row.getByRole("button", { name: "Retry send", exact: true })).toHaveCount(0);
  await result.row.getByRole("button", { name: "Check delivery status", exact: true }).click();
  expect(result.posts).toHaveLength(1); expect(result.recoveries).toEqual([result.posts[0].body.idempotency_key, result.posts[0].body.idempotency_key]);
  expect(result.errors).toEqual([]);
});

test("notice details retain frozen content and each provider attempt", async ({ page }) => {
  const result = await setup(page, "email-failure");
  await result.row.getByText("Delivery details", { exact: true }).click();
  await expect(result.row.getByText("borrower@example.test", { exact: true })).toBeVisible();
  await expect(result.row.getByText("Late-payment notice", { exact: true })).toBeVisible();
  await expect(result.row.getByText("Your loan payment remains outstanding.", { exact: true })).toBeVisible();
  await expect(result.row.getByText("Provider reference: provider-1", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  expect(result.posts).toEqual([]); expect(result.errors).toEqual([]);
});
