import { expect, test, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import path from "node:path";
import { readFile } from "node:fs/promises";

const base = "https://file-delivery.test";
let script: Buffer, css: Buffer;
test.beforeAll(async () => {
  const root = process.cwd(), resolve = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(resolve.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const hooks = await readFile(path.join(root, "src/hooks/useApi.ts"), "utf8");
  const mocks = [...hooks.matchAll(/export (?:async )?(?:function|const|class) (\w+)/g)].map(([, name]) =>
    `export const ${name}=${name === "useAuthedApi" ? "()=>request" : name === "useCurrentUser" ? "()=>({data:{id:'staff'},authScope:'staff',authReady:true})" : "()=>({})"};`).join("\n");
  const modules: Record<string, string> = {
    "@/hooks/useApi": `import{api}from'@/lib/api';const request=(url,opts)=>api(url,{...opts,retryDelaysMs:[]});${mocks}`,
    "@/lib/consoleAuth": "export const useConsoleAuth=()=>({isSignedIn:false,getToken:async()=>null});export const visualQaUser=()=>null;",
    "@/store/role": "export const useActiveProfile=()=>({email:'staff@example.test'});",
  };
  const result = await esbuild.build({
    stdin: { resolveDir: root, loader: "tsx", contents: `
      import React from'react';import{createRoot}from'react-dom/client';
      import{QueryClient,QueryClientProvider}from'@tanstack/react-query';
      import{AIIntakeEmailWorkspace,AIIntakeClientConversation}from'@/components/communications/AIIntakeClientCommunications';
      import{api}from'@/lib/api';import'@/app/globals.css';import'@/app/app-extras.css';
      const adapter={loadClientThread:()=>api('/fixture-client-thread'),replyClientThread:()=>{throw Error('Unexpected portal send')}};
      const sms=new URL(location.href).searchParams.has('sms');
      const profileId=new URL(location.href).searchParams.has('profileless')?null:'profile-a';
      const client=new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}});
      createRoot(document.getElementById('root')).render(<QueryClientProvider client={client}>
       <div className='app' data-dark='0' style={{display:'block',padding:16}}>
        {sms?<AIIntakeClientConversation adapter={adapter} intakeId='intake-a' profileId={profileId} clientName='Synthetic Client'/>:
         <AIIntakeEmailWorkspace profileId='profile-a' clientName='Synthetic Client'/>}
       </div></QueryClientProvider>);` },
    bundle: true, write: false, outdir: "fixture", platform: "browser", jsx: "automatic",
    alias: { "@": path.join(root, "src") }, loader: { ".module.css": "local-css" },
    define: { "process.env": JSON.stringify({ NEXT_PUBLIC_API_URL: base }), "process.env.NODE_ENV": '"development"' },
    plugins: [{ name: "fixture-hooks", setup(build: { onResolve: Function; onLoad: Function }) {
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

type Mode = "failed" | "unknown" | "missing" | "rejected" | "history" | "sms" | "sms-unknown" | "sms-pending" | "sms-profileless";
type Posted = { path: string; key: string | undefined; body: Record<string, unknown> | null };
async function harness(page: Page, mode: Mode) {
  const errors: string[] = [], posts: Posted[] = [], recoveries: string[] = [], recoveryPaths: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  let accepted = false, recorded = mode === "history", recovery = mode === "missing" ? "missing" : "uncertain";
  const failed = { status: "failed", label: "Couldn’t deliver", reason: "Provider rejected this message.", action: "retry", can_retry: true };
  const sent = { status: "sent", label: "Sent", reason: null, action: "none", can_retry: false };
  const smsState = { phone: "+15555550100", can_send: true, transactional_consented: true, marketing_consented: false, opted_out: false, provider_available: true, delivery_enabled: true, grants: [], blocked_reason: null };
  const thread = { id: "thread-a", subject: "Payment reminder", to_email: "client@example.test", cc_emails: [], participant_names: ["Synthetic Client"], can_reply: true, owner_name: "Staff", unread_count: 0, created_at: "2026-12-01T17:00:00Z" };
  const email = (status: string, id: string) => ({ id, thread_id: thread.id, direction: "outbound", subject: thread.subject, body: "Your payment is due tomorrow.", delivery_status: status, delivery: status === "failed" ? { ...failed, can_retry: !accepted, action: accepted ? "none" : "retry" } : sent, created_at: "2026-12-01T17:00:00Z" });
  const detail = () => ({ thread, messages: accepted ? [email("failed", "message-a"), email("sent", "message-b")] : [email("failed", "message-a")], delivery: accepted ? sent : failed, dispatch_id: "dispatch-a" });
  const smsThread = () => ({ messages: [{ id: "portal-a", role: "user", sender_kind: "underwriter", author_name: "Staff", content: "Your payment is due tomorrow.", created_at: "2026-12-01T17:00:00Z" }], sms_state: smsState,
    sms_messages: [{ id: accepted ? "sms-b" : "sms-a", direction: "outbound", context: "intake_client", portal_message_id: "portal-a", body: "Your payment is due tomorrow.", status: accepted ? "sent" : "failed", delivery: accepted ? sent : failed, created_at: "2026-12-01T17:00:00Z" }] });
  await page.route(`${base}/**`, async route => {
    const req = route.request(), p = new URL(req.url()).pathname, method = req.method();
    if (p === "/") return route.fulfill({ contentType: "text/html", body: '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"></head><body><div id="root"></div><script src="/fixture.js"></script></body></html>' });
    if (p === "/fixture.js") return route.fulfill({ contentType: "application/javascript", body: script });
    if (p === "/fixture.css") return route.fulfill({ contentType: "text/css", body: css });
    if (method === "POST") posts.push({ path: p, key: req.headers()["idempotency-key"], body: req.postData() ? req.postDataJSON() : null });
    if (p.endsWith("/communications/contacts")) return route.fulfill({ json: [{ id: "client", name: "Synthetic Client", kind: "client", email: "client@example.test", is_primary: true }] });
    if (p.endsWith("/communications/links")) return route.fulfill({ json: [] });
    if (p.endsWith("/communications/email/attachments")) return route.fulfill({ json: { options: [], direct_client_contact_suppressed: false } });
    if (p.endsWith("/communications/sms-consent")) return route.fulfill({ json: smsState });
    if (p.endsWith("/fixture-client-thread")) return route.fulfill({ json: smsThread() });
    if (p.includes("/communications/deliveries/") || p.includes("/client-thread/deliveries/")) {
      recoveryPaths.push(p);
      recoveries.push(p.split("/").at(-1)!);
      if (recovery === "missing") return route.fulfill({ status: 404, json: { detail: "No dispatch found." } });
      if (recovery === "sent") { accepted = true; recorded = true; }
      return route.fulfill({ json: { dispatch_id: "dispatch-a", delivery: recovery === "sent" ? sent : { status: "uncertain", label: "Delivery unconfirmed", action: "refresh", can_retry: false }, thread_id: recorded ? thread.id : null, message_id: recorded ? "message-b" : null } });
    }
    if (p.endsWith("/sms-retry")) {
      if ((mode === "sms-unknown" || mode === "sms-profileless") && posts.filter(post => post.path.endsWith("/sms-retry")).length === 1) return route.fulfill({ status: 503, json: { detail: "Connection lost after provider handoff." } });
      if (mode === "sms-pending") return route.fulfill({ json: { ...smsThread(), delivery: { status: "uncertain", label: "Delivery unconfirmed", action: "refresh", can_retry: false }, dispatch_id: "dispatch-a" } });
      accepted = true; return route.fulfill({ json: smsThread() });
    }
    if (p.endsWith("/communications/email/threads")) {
      if (method !== "POST") return route.fulfill({ json: recorded ? [thread] : [] });
      if (mode === "rejected") return route.fulfill({ status: 422, json: { detail: "Review the verified recipient." } });
      if ((mode === "unknown" || mode === "missing") && posts.filter(post => post.path === p).length === 1) return route.fulfill({ status: 503, json: { detail: "Connection lost after provider handoff." } });
      recorded = true; accepted = mode === "missing"; return route.fulfill({ json: detail() });
    }
    if (p.endsWith("/retry") || method === "POST" && p.endsWith("/messages")) { accepted = p.endsWith("/retry"); return route.fulfill({ json: detail() }); }
    if (p.includes("/communications/email/threads/")) return route.fulfill({ json: detail() });
    return route.fulfill({ json: {} });
  });
  await page.goto(base + (mode === "sms-profileless" ? "/?sms&profileless" : mode.startsWith("sms") ? "/?sms" : "/"));
  return { posts, recoveries, recoveryPaths, errors, recover: (status: string) => { recovery = status; } };
}

async function compose(page: Page) {
  await expect(page.getByLabel("To", { exact: true })).toHaveValue("client");
  await page.getByLabel("Subject", { exact: true }).fill("Payment reminder");
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Your payment is due tomorrow.");
  await page.getByRole("button", { name: "Send email", exact: true }).click();
}

test("failed initial email retains its draft and retries the stored message before clearing", async ({ page }) => {
  const state = await harness(page, "failed"); await compose(page);
  await expect(page.getByRole("button", { name: "Retry send", exact: true })).toBeVisible();
  await expect(page.getByLabel("Subject", { exact: true })).toHaveValue("Payment reminder");
  await expect(page.getByRole("textbox", { name: "Message", exact: true })).toHaveValue("Your payment is due tomorrow.");
  await expect(page.getByRole("button", { name: "Send email", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Retry send", exact: true }).click();
  await expect(page.getByText("Sent", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Retry send", exact: true })).toHaveCount(0);
  expect(state.posts.map(post => post.path)).toEqual(["/api/v1/application-profiles/profile-a/communications/email/threads", "/api/v1/application-profiles/profile-a/communications/email/threads/thread-a/messages/message-a/retry"]);
  expect(state.posts[0].key).toBe(state.posts[0].body?.idempotency_key);
  expect(state.posts[1].key).toBeTruthy(); expect(state.posts[1].key).not.toBe(state.posts[0].key);
  await page.getByRole("button", { name: "New email", exact: true }).click();
  await expect(page.getByLabel("Subject", { exact: true })).toHaveValue("");
  await expect(page.getByRole("textbox", { name: "Message", exact: true })).toHaveValue("");
  expect(state.errors).toEqual([]);
});

test("uncertain email freezes the draft and checks status without another send", async ({ page }) => {
  const state = await harness(page, "unknown"); await compose(page);
  await expect(page.getByRole("button", { name: "Check delivery status", exact: true })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Message", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "New email", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Check delivery status", exact: true }).click();
  await expect.poll(() => state.recoveries.length).toBe(1); expect(state.posts).toHaveLength(1);
  state.recover("sent"); await page.getByRole("button", { name: "Check delivery status", exact: true }).click();
  await expect(page.getByText("Sent", { exact: true })).toBeVisible();
  expect(state.recoveries).toEqual([state.posts[0].key, state.posts[0].key]); expect(state.posts).toHaveLength(1);
  expect(state.errors).toEqual([]);
});

test("failed email reply retains its draft and offers one retry until accepted", async ({ page }) => {
  const state = await harness(page, "history");
  const reply = page.getByRole("textbox", { name: "Email reply", exact: true });
  await reply.fill("Your payment is due tomorrow.");
  await page.getByRole("button", { name: "Send reply", exact: true }).click();
  await expect(reply).toHaveValue("Your payment is due tomorrow.");
  await expect(reply).toBeDisabled();
  await expect(page.getByRole("button", { name: "Retry send", exact: true })).toHaveCount(1);
  await page.getByRole("button", { name: "Retry send", exact: true }).click();
  await expect(reply).toHaveValue(""); await expect(reply).toBeEnabled();
  expect(state.posts.map(post => post.path)).toEqual(["/api/v1/application-profiles/profile-a/communications/email/threads/thread-a/messages", "/api/v1/application-profiles/profile-a/communications/email/threads/thread-a/messages/message-a/retry"]);
  expect(state.posts[0].key).toBe(state.posts[0].body?.idempotency_key);
  expect(state.posts[1].key).not.toBe(state.posts[0].key); expect(state.errors).toEqual([]);
});

test("confirmed missing dispatch replays the exact initial intent and key", async ({ page }) => {
  const state = await harness(page, "missing"); await compose(page);
  await page.getByRole("button", { name: "Check delivery status", exact: true }).click();
  await expect(page.getByText("No send was recorded. Retry this same message.")).toBeVisible();
  await page.getByRole("button", { name: "Retry send", exact: true }).click();
  await expect(page.getByText("Sent", { exact: true })).toBeVisible();
  expect(state.posts).toHaveLength(2); expect(state.posts[1]).toEqual(state.posts[0]); expect(state.errors).toEqual([]);
});

test("definite request rejection preserves an editable email draft", async ({ page }) => {
  const state = await harness(page, "rejected"); await compose(page);
  await expect(page.getByText("Review the verified recipient.", { exact: true })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Message", exact: true })).toBeEnabled();
  await expect(page.getByRole("textbox", { name: "Message", exact: true })).toHaveValue("Your payment is due tomorrow.");
  await expect(page.getByRole("button", { name: "Check delivery status", exact: true })).toHaveCount(0);
  expect(state.posts).toHaveLength(1); expect(state.recoveries).toEqual([]); expect(state.errors).toEqual([]);
});

test("File email and portal SMS failures expose identical retry controls and consume a successful retry", async ({ page }) => {
  const email = await harness(page, "history");
  await expect(page.getByText("Couldn’t deliver", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Retry send", exact: true })).toHaveCount(1);
  await page.unroute(`${base}/**`);
  const sms = await harness(page, "sms");
  await expect(page.getByText("Couldn’t deliver", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Retry send", exact: true })).toHaveCount(1);
  await page.getByRole("button", { name: "Retry send", exact: true }).click();
  await expect(page.getByText("Sent", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Retry send", exact: true })).toHaveCount(0);
  expect(sms.posts).toHaveLength(1); expect(sms.posts[0].path).toBe("/api/v1/admin/ai-underwriter-leads/intake-a/client-thread/portal-a/sms-retry");
  expect(sms.posts[0].key).toBeTruthy(); expect(email.errors.concat(sms.errors)).toEqual([]);
});

for (const mode of ["sms-unknown", "sms-pending", "sms-profileless"] as const) test(`portal SMS ${mode} retry checks the durable claim without another provider send`, async ({ page }) => {
  const state = await harness(page, mode);
  await page.getByRole("button", { name: "Retry send", exact: true }).click();
  await expect(page.getByRole("button", { name: "Check delivery status", exact: true })).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Retry send", exact: true })).toHaveCount(0);
  state.recover("sent"); await page.getByRole("button", { name: "Check delivery status", exact: true }).click();
  await expect(page.getByText("Sent", { exact: true })).toBeVisible();
  expect(state.posts).toHaveLength(1); expect(state.recoveries).toEqual([state.posts[0].key]); expect(state.errors).toEqual([]);
  expect(state.recoveryPaths).toEqual([mode === "sms-profileless"
    ? `/api/v1/admin/ai-underwriter-leads/intake-a/client-thread/deliveries/${state.posts[0].key}`
    : `/api/v1/application-profiles/profile-a/communications/deliveries/${state.posts[0].key}`]);
});
