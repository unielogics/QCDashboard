import { expect, test, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import path from "node:path";
import { readFile } from "node:fs/promises";

const BASE = "https://loan-communications.test";
let script: Buffer, css: Buffer;
test.beforeAll(async () => {
  const root = process.cwd(), require = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(require.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const api = await readFile(path.join(root, "src/hooks/useApi.ts"), "utf8");
  const mocks = Object.fromEntries([...api.matchAll(/export (?:async )?(?:function|const|class) (\w+)/g)].map(([, name]) => [name,
    name === "useAuthedApi" ? "const useAuthedApi = () => request"
      : name === "useCurrentUser" ? "const useCurrentUser = () => ({data:{id:'staff-a'},authScope:'staff-a',authReady:true})"
        : `const ${name} = () => ({})`]));
  const modules: Record<string, string> = {
    "@/hooks/useApi": `import{ApiError}from'@/lib/api';const request=async(url,opts)=>{const r=await fetch('/api/v1'+url,opts);const data=await r.json();if(!r.ok)throw new ApiError(r.status,data.detail||'Request failed');return data};${Object.values(mocks).map(code => "export " + code + ";").join("\n")}`,
    "@/lib/consoleAuth": "export const useConsoleAuth=()=>({isSignedIn:false,getToken:async()=>null});export const visualQaUser=()=>null;",
    "@/store/role": "export const useActiveProfile=()=>({email:'staff@example.test'});",
  };
  const result = await esbuild.build({
    stdin: { resolveDir: root, loader: "tsx", contents: `
      import React,{useState} from 'react';import{createRoot}from'react-dom/client';
      import{QueryClient,QueryClientProvider}from'@tanstack/react-query';
      import{LoanCommunications}from'@/components/loans/LoanCommunications';
      import'@/app/globals.css';import'@/app/app-extras.css';
      const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
      function Fixture(){const [scope,setScope]=useState({loan:'loan-a',profile:'profile-a',user:'staff-a'});
       window.switchLoan=(loan,profile,user)=>setScope({loan,profile,user});
       const loan={id:scope.loan,profile_id:scope.profile,borrower_name:scope.profile==='profile-a'?'Alex Borrower':'Morgan Client',business_name:'Synthetic business'};
       return <div className="app" data-dark="0" style={{padding:16,display:'block'}}><LoanCommunications loan={loan} user={{id:scope.user}}/></div>}
      createRoot(document.getElementById('root')).render(<QueryClientProvider client={client}><Fixture/></QueryClientProvider>);` },
    bundle: true, write: false, outdir: "fixture", format: "iife", platform: "browser", jsx: "automatic", tsconfig: path.join(root, "tsconfig.json"),
    alias: { "@": path.join(root, "src") }, loader: { ".module.css": "local-css" },
    define: { "process.env": "{}", "process.env.NODE_ENV": '"development"' },
    plugins: [{ name: "mock-api", setup(build: { onResolve: Function; onLoad: Function }) {
      build.onResolve({ filter: /.*/ }, (args: { path: string; importer: string }) => {
        const key = args.path === "./useApi" && /[\\/]hooks[\\/]/.test(args.importer) ? "@/hooks/useApi" : args.path;
        return key in modules ? { path: key, namespace: "fixture" } : undefined;
      });
      build.onLoad({ filter: /.*/, namespace: "fixture" }, (args: { path: string }) => ({ contents: modules[args.path], resolveDir: root }));
    } }],
  });
  script = Buffer.from(result.outputFiles.find((file: { path: string }) => file.path.endsWith(".js"))!.contents);
  css = Buffer.from(result.outputFiles.find((file: { path: string }) => file.path.endsWith(".css"))!.contents);
});

type Mode = "available" | "blocked" | "provider-failed" | "history-error" | "missing-consent" | "unknown-send" | "not-recorded";
async function harness(page: Page, mode: Mode = "available") {
  page.on("pageerror", error => console.error("Loan communications fixture:", error.stack || error.message));
  const sends: { loan: string; body: string }[] = [], emailSends: Record<string, unknown>[] = [], receipts: string[] = [], requests: { path: string; key: string; body: string }[] = [], grants: Record<string, unknown>[] = [];
  let smsState = { phone: "+15555550100", can_send: !["blocked", "missing-consent"].includes(mode), transactional_consented: !["blocked", "missing-consent"].includes(mode), marketing_consented: false, delivery_enabled: false, grants: [] as Record<string, unknown>[], opted_out: mode === "blocked", provider_available: true, blocked_reason: mode === "blocked" ? "Client opted out of text messages." : mode === "missing-consent" ? "Transactional SMS consent is required." : null };
  const thread = (profile: string) => ({ id: "thread-" + profile, subject: "Loan update for " + profile, to_email: profile + "@example.test", cc_emails: [], participant_names: [profile], last_message_at: "2026-12-01T16:00:00Z", created_at: "2026-12-01T16:00:00Z", unread_count: 1, can_reply: true, owner_name: "Staff" });
  const messages: Record<string, unknown>[] = [];
  const accepted = { status: "sent", label: "Sent", reason: null, action: "none", can_retry: false };
  const rejected = { status: "failed", label: "Couldn’t deliver", reason: "Provider rejected this text.", action: "retry", can_retry: true };
  const history = () => ({ messages: [...messages], sms_state: smsState, delivery_warning: null, delivery_result: null });
  const seenKeys = new Map<string, Record<string, unknown>>();
  await page.route(`${BASE}/**`, async route => {
    const request = route.request(), url = new URL(request.url()), p = url.pathname;
    if (p === "/") return route.fulfill({ contentType: "text/html", body: '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"></head><body><div id="root"></div><script src="/fixture.js"></script></body></html>' });
    if (p === "/fixture.js") return route.fulfill({ contentType: "text/javascript", body: script });
    if (p === "/fixture.css") return route.fulfill({ contentType: "text/css", body: css });
    if (p.includes("/seen")) { receipts.push(p); return route.fulfill({ json: {} }); }
    if (p.endsWith("/communications/context")) {
      const loan = p.split("/")[5], profile = loan === "loan-b" ? "profile-b" : "profile-a";
      return route.fulfill({ json: { loan_id: loan, profile_id: profile, intake_id: null, direct_client_contact_suppressed: false, suppression_reason: null, sms_state: smsState } });
    }
    if (p.endsWith("/communications/sms-consent")) {
      if (request.method() === "POST") {
        const payload = request.postDataJSON(); grants.push(payload);
        smsState = { ...smsState, can_send: true, transactional_consented: true, blocked_reason: null,
          grants: [{ id: "grant-1", phone_e164: smsState.phone, consent_kind: "transactional", granted: true, method: "rep_attested", disclosure_version: "test-v1", consenter_name: payload.consenter_name, captured_by_name: "Staff", created_at: "2026-12-01T17:00:00Z", revoked_at: null }] };
      }
      return route.fulfill({ json: smsState });
    }
    if (p.endsWith("/communications/sms-disclosure")) return route.fulfill({ json: { version: "test-v1", brand: "Qualified Commercial", transactional: "I agree to transactional messages about my application and loan.", marketing: "Optional marketing messages.", legal: "I accept the messaging terms and privacy policy.", terms_url: "https://example.test/terms", privacy_url: "https://example.test/privacy" } });
    if (p.includes("/communications/deliveries/")) {
      if (mode === "not-recorded" && !seenKeys.has(p.split("/").at(-1)!)) return route.fulfill({ status: 404, json: { detail: "Delivery not found" } });
      return route.fulfill({ json: { dispatch_id: "dispatch-1", delivery: accepted, sms_message_id: "message-1", loan_id: "loan-a" } });
    }
    if (/\/communications\/sms\/[^/]+\/retry$/.test(p)) {
      const payload = request.postDataJSON(); requests.push({ path: p, key: payload.idempotency_key, body: "" });
      const original = messages.find(message => message.id === p.split("/").at(-2))!;
      sends.push({ loan: p.split("/")[5], body: String(original.body) });
      original.delivery = { ...accepted, label: "Sent after retry" };
      const child = { ...original, id: "message-2", dispatch_id: "dispatch-2", retry_of_message_id: original.id, status: "sent", delivery: accepted };
      messages.push(child);
      return route.fulfill({ json: { ...history(), dispatch_id: "dispatch-2", delivery: accepted, delivery_result: { ok: true, detail: "Accepted" } } });
    }
    if (p.endsWith("/communications/sms")) {
      if (request.method() === "POST") {
        const payload = request.postDataJSON(), body = payload.body;
        requests.push({ path: p, key: payload.idempotency_key, body });
        if (mode === "not-recorded" && requests.length === 1) return route.abort("connectionreset");
        if (seenKeys.has(payload.idempotency_key)) return route.fulfill({ json: seenKeys.get(payload.idempotency_key) });
        sends.push({ loan: p.split("/")[5], body });
        const ok = mode !== "provider-failed";
        messages.push({ id: "message-1", dispatch_id: "dispatch-1", direction: "outbound", body, status: ok ? "sent" : "failed", delivery: ok ? accepted : rejected, phone_e164: smsState.phone, created_at: "2026-12-01T17:00:00Z" });
        const result = { ...history(), dispatch_id: "dispatch-1", delivery: ok ? accepted : rejected, delivery_result: { ok, detail: ok ? "Accepted" : "Provider rejected this text." } };
        seenKeys.set(payload.idempotency_key, result);
        if (mode === "unknown-send") return route.abort("connectionreset");
        return route.fulfill({ json: result });
      }
      if (mode === "history-error") return route.fulfill({ status: 503, json: { detail: "Message history temporarily unavailable." } });
      return route.fulfill({ json: history() });
    }
    const profile = p.includes("profile-b") ? "profile-b" : "profile-a";
    if (p.endsWith("/communications/contacts")) return route.fulfill({ json: [{ id: "client", kind: "client", name: profile, email: profile + "@example.test", is_primary: true, phone: smsState.phone }] });
    if (p.endsWith("/communications/email/threads")) {
      if (request.method() === "POST") emailSends.push(request.postDataJSON());
      return route.fulfill({ json: request.method() === "POST" ? { thread: thread(profile), dispatch_id: "email-dispatch-1", delivery: accepted, messages: [{ id: "email-message-1", direction: "outbound", body: request.postDataJSON().body, delivery_status: "sent", delivery: accepted, created_at: "2026-12-01T17:00:00Z" }] } : [thread(profile)] });
    }
    if (p.includes("/communications/email/threads/")) return route.fulfill({ json: { thread: thread(profile), messages: [{ id: "inbound-" + profile, direction: "inbound", body: "A client message on " + profile, delivery_status: "received", created_at: "2026-12-01T16:00:00Z" }] } });
    if (p.endsWith("/communications/email/attachments")) return route.fulfill({ json: { options: [], direct_client_contact_suppressed: false } });
    if (p.endsWith("/communications/links")) return route.fulfill({ json: [] });
    return route.fulfill({ json: {} });
  });
  await page.goto(BASE + "/");
  await expect(page.getByRole("region", { name: "Loan communications" })).toBeVisible();
  return { sends, emailSends, receipts, requests, grants };
}

test("loan email uses the verified file contact and does not post invalid intake receipts", async ({ page }) => {
  const state = await harness(page);
  await expect(page.getByText("A client message on profile-a")).toBeVisible();
  await page.getByRole("button", { name: "New email", exact: true }).click();
  await expect(page.getByLabel("To", { exact: true })).toHaveValue("client");
  await page.getByLabel("Subject", { exact: true }).fill("Payment question");
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Please review your next payment.");
  await page.getByRole("button", { name: "Send email", exact: true }).click();
  await expect.poll(() => state.emailSends.length).toBe(1);
  expect(state.emailSends[0]).toMatchObject({ to_contact_id: "client", subject: "Payment question", body: "Please review your next payment." });
  expect(state.receipts).toEqual([]);
});

test("loan SMS is sent once to the exact facility and clears only an accepted draft", async ({ page }) => {
  const state = await harness(page);
  await page.getByRole("tab", { name: "SMS", exact: true }).click();
  const input = page.getByPlaceholder("Write a text to the client");
  await input.fill("Your payment is due tomorrow.");
  await page.getByRole("button", { name: "Send SMS", exact: true }).click();
  await expect(page.getByText("Text accepted for delivery.")).toBeVisible();
  await expect(input).toHaveValue("");
  expect(state.sends).toEqual([{ loan: "loan-a", body: "Your payment is due tomorrow." }]);
});

test("opted-out clients cannot receive loan texts", async ({ page }) => {
  const state = await harness(page, "blocked");
  await page.getByRole("tab", { name: "SMS", exact: true }).click();
  await expect(page.getByText("Client opted out of text messages.")).toBeVisible();
  await expect(page.getByPlaceholder("Write a text to the client")).toBeDisabled();
  await expect(page.getByRole("button", { name: "Send SMS", exact: true })).toBeDisabled();
  expect(state.sends).toHaveLength(0);
});

test("provider rejection keeps the unsent SMS draft", async ({ page }) => {
  await harness(page, "provider-failed");
  await page.getByRole("tab", { name: "SMS", exact: true }).click();
  const input = page.getByPlaceholder("Write a text to the client");
  await input.fill("Payment reminder");
  await page.getByRole("button", { name: "Send SMS", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Provider rejected this text." })).toBeVisible();
  await expect(input).toHaveValue("Payment reminder");
});

test("missing consent opens the shared file consent flow and requires an explicit agreement", async ({ page }) => {
  const state = await harness(page, "missing-consent");
  await page.getByRole("tab", { name: "SMS", exact: true }).click();
  await expect(page.getByRole("region", { name: "Text consent", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Send SMS", exact: true })).toBeDisabled();
  expect(state.grants).toHaveLength(0);
  await page.screenshot({ path: test.info().outputPath("loan-consent-required.png"), fullPage: true });
  await page.getByRole("button", { name: "Record consent given by phone" }).click();
  await expect(page.getByRole("button", { name: "Record consent", exact: true })).toBeDisabled();
  await page.getByLabel("Application messages").check();
  await page.getByLabel("Terms and privacy accepted").check();
  await page.getByLabel("Consenter name", { exact: true }).fill("Alex Borrower");
  await page.getByRole("button", { name: "Record consent", exact: true }).click();
  await expect(page.getByText("Text consent recorded.", { exact: true })).toBeVisible();
  const input = page.getByPlaceholder("Write a text to the client");
  await expect(input).toBeEnabled();
  expect(state.grants).toHaveLength(1);
  expect(state.grants[0]).toMatchObject({ phone: "+15555550100", transactional: true, marketing: false, accepted_legal: true, method: "rep_attested", consenter_name: "Alex Borrower" });
  expect(state.sends).toHaveLength(0);
  expect(await input.evaluate(element => element.getBoundingClientRect().height)).toBeGreaterThanOrEqual(34);
  await page.screenshot({ path: test.info().outputPath("loan-consent-ready.png"), fullPage: true });
});

test("a saved failed text has the shared retry action and cannot resend its successful retry", async ({ page }) => {
  const state = await harness(page, "provider-failed");
  await page.getByRole("tab", { name: "SMS", exact: true }).click();
  const input = page.getByPlaceholder("Write a text to the client");
  await input.fill("Please review this payment.");
  await page.getByRole("button", { name: "Send SMS", exact: true }).click();
  const failedNotice = page.getByRole("alert").filter({ hasText: "Provider rejected this text." });
  await expect(failedNotice).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("loan-sms-retry.png"), fullPage: true });
  await failedNotice.getByRole("button", { name: "Retry send", exact: true }).click();
  await expect(input).toHaveValue("");
  await expect(page.getByRole("button", { name: "Retry send", exact: true })).toHaveCount(0);
  expect(state.sends).toHaveLength(2);
  expect(state.requests[1].path).toMatch(/\/sms\/message-1\/retry$/);
  expect(state.requests[1].key).not.toBe(state.requests[0].key);
});

test("an uncertain send checks its existing request and never posts another message", async ({ page }) => {
  const state = await harness(page, "unknown-send");
  await page.getByRole("tab", { name: "SMS", exact: true }).click();
  const input = page.getByPlaceholder("Write a text to the client");
  await input.fill("This send response may be interrupted.");
  await page.getByRole("button", { name: "Send SMS", exact: true }).click();
  await expect(page.getByText("Delivery unconfirmed", { exact: true })).toBeVisible();
  await expect(input).toBeDisabled();
  await expect(input).toHaveValue("This send response may be interrupted.");
  await expect(page.getByRole("button", { name: "Retry send", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Check delivery status", exact: true }).click();
  await expect(input).toHaveValue("");
  expect(state.requests).toHaveLength(1); expect(state.sends).toHaveLength(1);
});

test("a request missing from delivery history retries the same key", async ({ page }) => {
  const state = await harness(page, "not-recorded");
  await page.getByRole("tab", { name: "SMS", exact: true }).click();
  const input = page.getByPlaceholder("Write a text to the client");
  await input.fill("Retry this exact request safely.");
  await page.getByRole("button", { name: "Send SMS", exact: true }).click();
  await page.getByRole("button", { name: "Check delivery status", exact: true }).click();
  await page.getByRole("button", { name: "Retry send", exact: true }).click();
  await expect(input).toHaveValue("");
  expect(state.requests).toHaveLength(2); expect(state.requests[0].key).toBe(state.requests[1].key);
  expect(state.sends).toHaveLength(1);
});

test("account and loan changes do not reuse another file's email history", async ({ page }) => {
  await harness(page);
  await expect(page.getByText("A client message on profile-a")).toBeVisible();
  await page.evaluate(() => (window as unknown as { switchLoan: Function }).switchLoan("loan-b", "profile-b", "staff-b"));
  await expect(page.getByText("A client message on profile-b")).toBeVisible();
  await expect(page.getByText("A client message on profile-a")).toHaveCount(0);
});
