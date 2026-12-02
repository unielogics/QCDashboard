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
    "@/hooks/useApi": `const request=async(url,opts)=>{const r=await fetch('/api/v1'+url,opts);const data=await r.json();if(!r.ok)throw Error(data.detail||'Request failed');return data};${Object.values(mocks).map(code => "export " + code + ";").join("\n")}`,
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

type Mode = "available" | "blocked" | "provider-failed" | "history-error";
async function harness(page: Page, mode: Mode = "available") {
  page.on("pageerror", error => console.error("Loan communications fixture:", error.stack || error.message));
  const sends: { loan: string; body: string }[] = [], emailSends: Record<string, unknown>[] = [], receipts: string[] = [];
  const smsState = { phone: "+15555550100", can_send: mode !== "blocked", transactional_consented: mode !== "blocked", opted_out: mode === "blocked", provider_available: true, blocked_reason: mode === "blocked" ? "Client opted out of text messages." : null };
  const thread = (profile: string) => ({ id: "thread-" + profile, subject: "Loan update for " + profile, to_email: profile + "@example.test", cc_emails: [], participant_names: [profile], last_message_at: "2026-12-01T16:00:00Z", created_at: "2026-12-01T16:00:00Z", unread_count: 1, can_reply: true, owner_name: "Staff" });
  const history = { messages: [], sms_state: smsState, delivery_warning: null, delivery_result: null };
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
    if (p.endsWith("/communications/sms")) {
      if (request.method() === "POST") {
        const body = request.postDataJSON().body;
        sends.push({ loan: p.split("/")[5], body });
        const ok = mode !== "provider-failed";
        return route.fulfill({ json: { ...history, messages: ok ? [{ id: "message-1", direction: "outbound", body, status: "sent", phone_e164: smsState.phone, created_at: "2026-12-01T17:00:00Z" }] : [], delivery_result: { ok, detail: ok ? "Accepted" : "Provider rejected this text." } } });
      }
      if (mode === "history-error") return route.fulfill({ status: 503, json: { detail: "Message history temporarily unavailable." } });
      return route.fulfill({ json: history });
    }
    const profile = p.includes("profile-b") ? "profile-b" : "profile-a";
    if (p.endsWith("/communications/contacts")) return route.fulfill({ json: [{ id: "client", kind: "client", name: profile, email: profile + "@example.test", is_primary: true, phone: smsState.phone }] });
    if (p.endsWith("/communications/email/threads")) {
      if (request.method() === "POST") emailSends.push(request.postDataJSON());
      return route.fulfill({ json: request.method() === "POST" ? { thread: thread(profile), messages: [] } : [thread(profile)] });
    }
    if (p.includes("/communications/email/threads/")) return route.fulfill({ json: { thread: thread(profile), messages: [{ id: "inbound-" + profile, direction: "inbound", body: "A client message on " + profile, delivery_status: "received", created_at: "2026-12-01T16:00:00Z" }] } });
    if (p.endsWith("/communications/email/attachments")) return route.fulfill({ json: { options: [], direct_client_contact_suppressed: false } });
    if (p.endsWith("/communications/links")) return route.fulfill({ json: [] });
    return route.fulfill({ json: {} });
  });
  await page.goto(BASE + "/");
  await expect(page.getByRole("region", { name: "Loan communications" })).toBeVisible();
  return { sends, emailSends, receipts };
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
  await expect(page.getByText("Provider rejected this text.")).toBeVisible();
  await expect(input).toHaveValue("Payment reminder");
});

test("account and loan changes do not reuse another file's email history", async ({ page }) => {
  await harness(page);
  await expect(page.getByText("A client message on profile-a")).toBeVisible();
  await page.evaluate(() => (window as unknown as { switchLoan: Function }).switchLoan("loan-b", "profile-b", "staff-b"));
  await expect(page.getByText("A client message on profile-b")).toBeVisible();
  await expect(page.getByText("A client message on profile-a")).toHaveCount(0);
});
