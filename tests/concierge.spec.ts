import { expect, test, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import path from "node:path";
import type { ConciergeLead, ConciergePage } from "../src/lib/concierge";

const origin = "https://concierge.test";
const intake = "12345678-8765-4098-9000-000000000001";
const now = "2026-12-28T15:00:00Z";
const queue = "/messages?view=concierge";
const detail = queue + "&intake_id=" + intake;

let script: Buffer, css: Buffer;
test.beforeAll(async () => {
  const root = process.cwd(), resolve = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(resolve.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const modules: Record<string, string> = {
    "@/hooks/useApi": `import{api}from'@/lib/api';
      const call=(path,opts)=>api(path,{...opts,authToken:'synthetic',retryDelaysMs:[]});
      export const useAuthedApi=()=>call;
      export const useCurrentUser=()=>({authScope:'test',data:{id:'staff',role:window.fixtureRole}});`,
    "@/lib/consoleAuth": "export const useConsoleAuth=()=>({getToken:async()=>null});",
    "next/navigation": "export const useSearchParams=()=>new URLSearchParams(location.search);export const useRouter=()=>({});",
    "next/link": "export default function Link({prefetch,...props}){return <a {...props}/>}",
    "./NewMessageDrawer": "export const NewMessageDrawer=()=>null;",
    "./UnifiedThreadConversation": "export const UnifiedThreadConversation=()=>null;",
  };
  const result = await esbuild.build({
    stdin: { resolveDir: root, loader: "tsx", contents: `
      import{createRoot}from'react-dom/client';
      import{QueryClient,QueryClientProvider}from'@tanstack/react-query';
      import{UnifiedMessagesInbox}from'@/components/communications/UnifiedMessagesInbox';
      import{UltraFlexDraftProgress}from'@/components/file/UltraFlexDraftProgress';
      import'@/app/globals.css';import'@/app/app-extras.css';
      createRoot(document.getElementById('root')).render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}>
       <div className="app" data-dark="0" style={{display:'block',padding:16}}>
        {location.pathname.startsWith('/files/')
          ?<UltraFlexDraftProgress progress={{stage:'banking',sms_verified:true}} intakeId="${intake}" canSend={false}/>
          :<UnifiedMessagesInbox/>}
       </div></QueryClientProvider>);` },
    bundle: true, write: false, outdir: "fixture", platform: "browser", jsx: "automatic",
    alias: { "@": path.join(root, "src") }, loader: { ".module.css": "local-css" },
    define: { "process.env": JSON.stringify({ NEXT_PUBLIC_API_URL: origin }), "process.env.NODE_ENV": '"development"' },
    plugins: [{ name: "synthetic-hooks", setup(build: { onResolve: Function; onLoad: Function }) {
      build.onResolve({ filter: /.*/ }, (args: { path: string }) => args.path in modules ? { path: args.path, namespace: "fixture" } : undefined);
      build.onLoad({ filter: /.*/, namespace: "fixture" }, (args: { path: string }) => ({ contents: modules[args.path], resolveDir: root, loader: "tsx" }));
    } }],
  });
  script = Buffer.from(result.outputFiles.find((file: { path: string }) => file.path.endsWith(".js"))!.contents);
  css = Buffer.from(result.outputFiles.find((file: { path: string }) => file.path.endsWith(".css"))!.contents);
});

function inquiry(): ConciergeLead {
  return {
    intake_id: intake, profile_id: "profile", owner_id: null, owner_name: null, stage: "banking",
    missing: ["statements", "owners"], completed: ["business"], progress: { connection: "connected", statements: "in_progress" },
    verified: true, locale: "es", sms: true, whatsapp: true, channel: "whatsapp", cohort: "assisted",
    last_action: "welcome", last_action_at: now, started_at: now, due_at: "2026-12-28T15:02:00Z",
    accepted_at: null, delivered_at: null, reply_at: null, callback_at: null,
    handoff: false, escalated: false, callback_requested: false, status: "draft", priority: "waiting",
    draft: "IA de Qualified Commercial. Vea el próximo paso en la solicitud segura. STOP para cancelar.",
    guidance: "Su banco está conectado. La importación sigue en curso.", ai_assisted: false,
    timeline: [{ event: "preferences", at: now }], version: 3,
  };
}

async function fixture(page: Page, role = "super_admin") {
  const posts: unknown[] = [], requests: string[] = [], errors: string[] = [];
  const item = inquiry();
  const state = { conflict: false, denied: false, coverage: true, ai: true,
    transport: { sms: "blocked", call: "blocked", whatsapp: "blocked" } };
  page.on("pageerror", e => errors.push(e.message));
  await page.route("**/*", async route => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin !== origin) { errors.push("external request"); return route.abort(); }
    if (url.pathname === "/messages" || url.pathname === "/files/" + intake) return route.fulfill({
      contentType: "text/html", body: `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
      <link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script>window.fixtureRole=${JSON.stringify(role)}</script><script src="/app.js"></script></body></html>`,
    });
    if (url.pathname === "/app.js") return route.fulfill({ contentType: "application/javascript", body: script });
    if (url.pathname === "/app.css") return route.fulfill({ contentType: "text/css", body: css });
    requests.push(url.pathname + url.search);
    if (url.pathname === "/api/v1/communications/concierge/alerts" && req.method() === "GET")
      return route.fulfill({ json: { waiting: 3, overdue: 1 } });
    if (url.pathname === "/api/v1/communications/contacts") return route.fulfill({ json: { items: [], total: 0, unread_total: 0 } });
    if (url.pathname === "/api/v1/communications/concierge" && req.method() === "GET") {
      if (state.denied) return route.fulfill({ status: 403, json: { detail: "sensitive error" } });
      const response: ConciergePage = {
        now, ai_available: state.ai, coverage_open: state.coverage, transport: state.transport,
        health: { oldest_seconds: 62, errors: 0, duplicates: 1, paused: true }, items: [item], total: 1,
        metrics: { eligible: 10, contacted: 8, p50_seconds: 31, p90_seconds: 135, within_120_pct: 70, replies: 2,
          reply_p50_seconds: 35, reply_p90_seconds: 101, reply_within_120_pct: 100, submitted: 4, completed: 3, human_review: 1 },
      };
      return route.fulfill({ json: response });
    }
    if (url.pathname === "/api/v1/communications/concierge/" + intake && req.method() === "POST") {
      const body = req.postDataJSON();
      posts.push(body);
      item.version++;
      if (state.conflict) {
        item.owner_id = "other"; item.owner_name = "Synthetic staff";
        return route.fulfill({ status: 409, json: { detail: "sensitive error" } });
      }
      if (body.action === "claim") { item.owner_id = "staff"; item.handoff = true; }
      if (body.action === "sms_recorded") {
        item.can_record_sms = false;
        item.draft = null;
        item.due_at = null;
        item.timeline.unshift({ event: "sms_recorded", at: now });
      }
      if (body.action === "suggest") item.ai_assisted = true;
      if (body.action === "retry") item.status = "paused";
      if (body.action === "release") { item.owner_id = null; item.handoff = false; item.status = "draft"; }
      if (body.action === "handoff") { item.handoff = true; item.owner_id = null; }
      if (body.action === "escalate") item.escalated = true;
      if (body.action === "callback_done") { item.callback_requested = false; item.callback_at = now; item.due_at = null; }
      return route.fulfill({ json: {} });
    }
    errors.push("unexpected route " + url.pathname);
    return route.abort();
  });
  return { item, state, posts, requests, errors };
}

test("Messages → queue → exact file, scoped takeover, suggested draft and handoff", async ({ page }) => {
  const f = await fixture(page);
  await page.goto(origin + "/messages");
  await expect(page.getByText("3 awaiting follow-up · 1 overdue")).toBeVisible();
  await page.getByRole("link", { name: "Application concierge" }).click();
  await expect(page.getByRole("heading", { name: "Application concierge" })).toBeVisible();
  await expect(page.getByText(/70.0%/)).toBeVisible();
  await expect(page.getByText(/p50 31s · p90 2m 15s/)).toBeVisible();
  await expect(page.getByText(/100.0%/)).toBeVisible();
  await expect(page.getByText(/SMS blocked · Calls blocked · WhatsApp blocked/)).toBeVisible();
  await expect(page.getByText(/left$/)).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("queue.png"), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("link", { name: /File 12345678/ }).click();
  await expect(page).toHaveURL(origin + detail);
  await expect(page.getByText(/WhatsApp draft/)).toBeVisible();
  await expect(page.getByText(/SMS draft/)).toHaveCount(0);
  await expect(page.getByText("Connected", { exact: true })).toBeVisible();
  await expect(page.getByText("In progress", { exact: true })).toBeVisible();
  await expect(page.getByText(/La importación sigue/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Open file" })).toHaveAttribute("href", "/files/" + intake);
  await page.getByRole("button", { name: "Take over" }).click();
  await page.getByRole("button", { name: "Suggest with AI" }).click();
  await expect(page.getByText(/AI assisted/)).toBeVisible();
  await page.getByRole("heading", { name: "Application concierge" }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath("file.png"), fullPage: true });
  await page.getByRole("button", { name: "Hand off to team" }).click();
  await expect(page.getByText("Owner · Unassigned")).toBeVisible();
  await page.getByRole("button", { name: "Escalate" }).click();
  await expect(page.getByText("Escalated", { exact: true })).toBeVisible();
  await expect(page.locator('a[href^="tel:"],a[href^="sms:"],a[href^="https:"]')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(f.posts).toEqual(["claim", "suggest", "handoff", "escalate"].map((action, i) => ({ action, version: i + 3 })));
  expect(f.errors).toEqual([]);
});

test("file link opens only its inquiry, refresh removes drafts after opt-out or denied access", async ({ page }) => {
  const f = await fixture(page, "loan_exec");
  f.state.ai = false;
  f.item.owner_id = "staff";
  f.item.channel = "sms"; f.item.whatsapp = false; f.item.locale = "en";
  f.item.draft = "Qualified Commercial AI. Check your secure application. STOP to opt out.";
  await page.goto(origin + "/files/" + intake);
  await page.getByRole("link", { name: "Application concierge" }).click();
  await expect(page.getByText(/SMS draft/)).toBeVisible();
  await expect(page.getByText(/Check your secure application/)).toBeVisible();
  await expect(page.getByText(/AI suggestions are off/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Suggest with AI" })).toHaveCount(0);
  expect(f.requests.every(path => path === "/api/v1/communications/concierge?intake_id=" + intake)).toBe(true);
  f.item.status = "suppressed"; f.item.sms = false;
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(page.getByText(/No messaging draft/)).toBeVisible();
  await expect(page.getByText(/Check your secure application/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Take over" })).toHaveCount(0);
  f.state.denied = true;
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(page.getByRole("alert")).toHaveText(/unavailable/);
  await expect(page.getByText(/File 12345678|sensitive error/)).toHaveCount(0);
  expect(f.posts).toEqual([]);
  expect(f.errors).toEqual([]);
});

test("staff role and exact identity gate direct access", async ({ page }) => {
  const f = await fixture(page, "broker");
  await page.goto(origin + detail);
  await expect(page.getByText(/Application concierge unavailable/)).toBeVisible();
  expect(f.requests).toEqual([]);
  expect(f.errors).toEqual([]);
});

test("malformed, duplicated or mismatched file links never open another contact", async ({ page }) => {
  const f = await fixture(page);
  for (const path of [queue + "&intake_id=", detail + "&intake_id=" + intake, queue + "&intake_id=invalid"]) {
    await page.goto(origin + path);
    await expect(page.getByText(/Application concierge unavailable/)).toBeVisible();
  }
  expect(f.requests).toEqual([]);
  await page.goto(origin + detail.replace(/1$/, "2"));
  await expect(page.getByText(/No concierge inquiry/)).toBeVisible();
  await expect(page.getByText(/File 12345678|IA de Qualified Commercial/)).toHaveCount(0);
  expect(f.errors).toEqual([]);
});

test("a claim race rechecks the owner and never retries the mutation", async ({ page }) => {
  const f = await fixture(page);
  f.state.conflict = true;
  f.item.due_at = "2026-12-28T14:59:00Z";
  await page.goto(origin + detail);
  await expect(page.getByText(/overdue/)).toBeVisible();
  await page.getByRole("button", { name: "Take over" }).click();
  await expect(page.getByRole("alert")).toHaveText(/Another update/);
  await expect(page.getByText("Owner · Synthetic staff")).toBeVisible();
  await expect(page.getByRole("button", { name: "Suggest with AI" })).toHaveCount(0);
  expect(f.posts).toEqual([{ action: "claim", version: 3 }]);
  expect(f.errors).toEqual([]);
});

test("recovery restores a failed draft only, release does not replay it", async ({ page }) => {
  const f = await fixture(page);
  Object.assign(f.item, { status: "dead_letter", owner_id: "staff", handoff: true });
  await page.goto(origin + detail);
  const restore = page.getByRole("button", { name: "Restore failed draft" });
  await restore.click();
  await expect(restore).toHaveCount(0);
  await page.getByRole("button", { name: "Release to queue" }).click();
  await expect(page.getByRole("button", { name: "Take over" })).toBeVisible();
  expect(f.posts).toEqual([{ action: "retry", version: 3 }, { action: "release", version: 4 }]);
  expect(f.errors).toEqual([]);
});

test("blocked channels cannot attest to phone activity or offer outdated guidance", async ({page}) => {
  const f = await fixture(page);
  Object.assign(f.item, { owner_id: "staff", can_record_sms: true, channel: "sms", whatsapp: false });
  await page.goto(origin + detail);
  await expect(page.getByText(/SMS draft/)).toBeVisible();
  await expect(page.getByRole("button", {name: "Record completed first SMS"})).toHaveCount(0);
  f.item.draft = "Call +1 (862) 384-1951. STOP to opt out.";
  f.item.guidance = "Use QC •1951";
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(page.getByText(/No messaging draft/)).toBeVisible();
  Object.assign(f.item, { callback_requested: true, channel: "callback", sms: false });
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(page.getByRole("button", { name: "Calling unavailable" })).toBeDisabled();
  await expect(page.getByText(/1951/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Record completed callback" })).toHaveCount(0);
  expect(f.posts).toEqual([]);
  expect(f.errors).toEqual([]);
});

test("a completed staff SMS is attested once without a sender or a delivery claim", async ({ page }) => {
  const f = await fixture(page);
  f.state.transport.sms = "ready";
  Object.assign(f.item, { can_record_sms: true, channel: "sms", whatsapp: false });
  await page.goto(origin + detail);
  await expect(page.getByText(/SMS ready · Calls blocked · WhatsApp blocked/)).toBeVisible();
  const button = page.getByRole("button", { name: "Record completed first SMS" });
  await expect(button).toHaveCount(0);
  await page.getByRole("button", { name: "Take over" }).click();
  await button.click();
  await expect(page.getByText(/separately verified as active and authorized for SMS/)).toBeVisible();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  expect(f.posts).toHaveLength(1);
  await button.click();
  await page.getByRole("button", { name: "Confirm SMS already sent" }).click();
  await expect(page.getByText("Response logged", { exact: true })).toBeVisible();
  await expect(button).toHaveCount(0);
  expect(f.posts).toEqual([{ action: "claim", version: 3 }, { action: "sms_recorded", version: 4 }]);
  expect(f.item.accepted_at || f.item.delivered_at).toBeNull();
  expect(f.errors).toEqual([]);
});

test("manual callback requires a claim and an explicit attestation, with no dial or send", async ({ page }) => {
  const f = await fixture(page);
  f.state.transport.call = "ready";
  f.state.coverage = false;
  Object.assign(f.item, { callback_requested: true, callback_at: now, channel: "callback", sms: false, whatsapp: false, handoff: true });
  await page.goto(origin + detail);
  await expect(page.getByText(/SMS blocked · Calls ready · WhatsApp blocked/)).toBeVisible();
  await expect(page.getByText("Outside coverage").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Calling unavailable" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Record completed callback" })).toHaveCount(0);
  await page.getByRole("button", { name: "Take over" }).click();
  await page.getByRole("button", { name: "Record completed callback" }).click();
  await expect(page.getByText(/separately verified as active and authorized for calls/)).toBeVisible();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  expect(f.posts).toHaveLength(1);
  await page.getByRole("button", { name: "Record completed callback" }).click();
  await page.getByRole("button", { name: "Confirm completed call" }).click();
  await expect(page.getByText("Response logged")).toBeVisible();
  expect(f.posts).toEqual([{ action: "claim", version: 3 }, { action: "callback_done", version: 4 }]);
  expect(f.errors).toEqual([]);
});
