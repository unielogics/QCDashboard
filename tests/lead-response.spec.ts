import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { ResponseAction, ResponseItem, ResponsePage, ResponseSummary } from "../src/lib/leadResponse";

const origin = "https://response.test";
const taskId = "12345678-8765-4098-9000-000000000001";
const queue = "/messages?view=response";
const detail = queue + "&intake_id=" + taskId;
const endpoint = "/api/v1/communications/lead-response";
const started = "2026-12-28T15:00:00Z";
const now = "2026-12-28T15:01:04Z";
const resume = "https://qualifiedcommercial.com/es/ultraflex?resume=1#apply";

test.use({
  serviceWorkers: "block",
  launchOptions: { args: ["--disable-background-networking", "--disable-quic", "--host-resolver-rules=MAP * ~NOTFOUND", "--proxy-server=http://127.0.0.1:9"] },
});

// Render the staff entry, bell, auth hooks, event stream and queue. Navigation,
// identity, unrelated panes and all server responses stay local to the fixture.
let script: string, css: string;
test.beforeAll(async () => {
  const root = process.cwd(), require = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(require.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const mocks: Record<string, string> = {
    "@clerk/nextjs": `
      import { useSyncExternalStore } from "react";
      const listen = f => { window.addEventListener("actor", f); return () => window.removeEventListener("actor", f) };
      export function useAuth() {
        const userId = useSyncExternalStore(listen, () => window.actor);
        return { isLoaded: true, isSignedIn: true, userId, sessionId: userId, getToken: async () => userId };
      }
      export const useClerk = () => ({});`,
    "next/navigation": `
      import { useSyncExternalStore } from "react";
      const listen = f => { window.addEventListener("route", f); return () => window.removeEventListener("route", f) };
      export const usePathname = () => useSyncExternalStore(listen, () => location.pathname);
      export const useRouter = () => ({ push: p => { history.pushState({}, "", p); window.dispatchEvent(new Event("route")) } });
      export const useSearchParams = () => new URLSearchParams(useSyncExternalStore(listen, () => location.search));`,
    "next/link": "export default function Link({prefetch,...props}) { return <a {...props}/> }",
    "@/components/messages/ThreadChatView": "export const ThreadChatView = () => null",
    "@/components/client/ClientOfferInbox": "export const ClientOfferInbox = () => null",
    "./components/NewThreadDialog": "export const NewThreadDialog = () => null",
    "./NewMessageDrawer": "export const NewMessageDrawer = () => null",
    "./UnifiedThreadConversation": "export const UnifiedThreadConversation = () => null",
  };
  const { outputFiles } = await esbuild.build({
    stdin: { resolveDir: root, loader: "tsx", contents: `
      import { createRoot } from "react-dom/client";
      import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
      import TopBar from "@/components/shell/TopBar";
      import Messages from "@/app/messages/page";
      import { LeadResponseProvider, LeadResponseAlert } from "@/components/communications/LeadResponseAccess";
      import { useLiveInvalidation } from "@/lib/liveInvalidation";
      import { useEffect } from "react";
      import { useCurrentUser } from "@/hooks/useApi";
      import { _setActiveProfileFromUser, useActiveProfile } from "@/store/role";
      function App() {
        useLiveInvalidation();
        const { data: me } = useCurrentUser();
        const profile = useActiveProfile();
        useEffect(() => { _setActiveProfileFromUser(me); }, [me]);
        if (!me || profile.role !== me.role) return null;
        return <div className="app" data-dark="0" style={{display:"flex",flexDirection:"column",height:"100dvh"}}>
          <LeadResponseProvider><TopBar/><LeadResponseAlert/>
            <main className="content content--wide" style={{flex:1,minWidth:0,overflowY:"auto"}}><Messages/></main>
          </LeadResponseProvider>
        </div>;
      }
      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      createRoot(document.getElementById("root")).render(<QueryClientProvider client={client}><App/></QueryClientProvider>);
    ` },
    write: false, outfile: "app.js", bundle: true, platform: "browser", jsx: "automatic",
    alias: { "@": path.join(root, "src") }, loader: { ".module.css": "local-css" },
    define: { "process.env": JSON.stringify({ NODE_ENV: "development", NEXT_PUBLIC_API_URL: origin }) },
    logLevel: "silent", plugins: [{
      name: "fixtures",
      setup(build: {
        onResolve: (opts: { filter: RegExp }, fn: (a: { path: string }) => unknown) => void;
        onLoad: (opts: { filter: RegExp; namespace: string }, fn: (a: { path: string }) => unknown) => void;
      }) {
        build.onResolve({ filter: /.*/ }, a => a.path in mocks ? { path: a.path, namespace: "fixture" } : undefined);
        build.onLoad({ filter: /.*/, namespace: "fixture" }, a => ({ contents: mocks[a.path], loader: "tsx", resolveDir: root }));
      },
    }],
  });
  const bundle = (suffix: string) => outputFiles.find((f: {path: string}) => f.path.endsWith(suffix)).text;
  script = bundle("app.js");
  const globals = execFileSync(process.execPath, [require.resolve("tailwindcss/lib/cli.js"), "-i", "src/app/globals.css"], { encoding: "utf8" });
  css = globals + await readFile("src/app/app-extras.css", "utf8") + bundle("app.css");
});

async function fixture(page: Page, actor = "admin") {
  const item: ResponseItem = {
    intake_id: taskId, version: 1, generation: 1, source: "google", kind: "verified_start", status: "open",
    owner_id: null, owner_name: null, phase: 60, started_at: started, due_at: "2026-12-28T15:02:00Z",
    acknowledged_at: null, attempted_at: null, connected_at: null, submitted_at: null,
    last_event_at: started, last_event: "verified_start", locale: "es", stage: "banking",
    missing: ["statements", "owners"], guidance: "La conexión está en curso.", draft: "Continúe en el portal seguro.",
    resume_url: resume, channel: "sms", verified: true, suppressed: false, allowed_actions: ["claim"],
    mode: "exception", assistant_status: "blocked", assistant_eligible_at: started, assistant_attempted_at: null,
    assistant_accepted_at: null, assistant_delivered_at: null, callback_requested_at: null, callback_completed_at: null,
    timeline: [{ event: "verified_start", at: started }],
  };
  const state = { item, alertCount: 1, status: 200, conflict: false, empty: false, reconnect: false, single: false, now,
    writes: [] as {version: number; action: ResponseAction}[], reads: [] as string[], errors: [] as string[], streams: [] as string[] };
  page.on("pageerror", e => state.errors.push(e.message));
  await page.addInitScript(value => {
    Object.assign(window, { actor: value });
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async (text: string) => { Object.assign(window, { copied: text }); } } });
  }, actor);
  await page.routeWebSocket("**/*", ws => ws.close());
  await page.route("**/*", async route => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin !== origin) { state.errors.push("external request"); return route.abort(); }
    if (url.pathname === "/app.js") return route.fulfill({ contentType: "text/javascript", body: script });
    if (url.pathname === "/app.css") return route.fulfill({ contentType: "text/css", body: css });
    if (url.pathname === "/messages") return route.fulfill({ contentType: "text/html", body: `
      <!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      <link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>` });
    const who = request.headers().authorization?.slice(7);
    if (request.method() === "GET") state.reads.push(url.pathname + url.search);
    if (url.pathname === "/api/v1/auth/me") {
      const role = who === "admin" ? "super_admin" : who === "exec" ? "loan_exec" : "broker";
      return route.fulfill({ json: { id: who, role, email: who + "@example.test", name: "Test User",
        account_status: "active", can_access_funding: true, consoles: [{key:"funding"}] } });
    }
    if (url.pathname === "/api/v1/communications/events") {
      state.streams.push(request.headers()["last-event-id"] || "");
      const resumed = state.reconnect && !!request.headers()["last-event-id"];
      const event = resumed ? "notification.created" : "sync.required";
      if (resumed) state.alertCount = 2;
      return route.fulfill({ contentType: "text/event-stream", body: `id: ready:${state.streams.length}\nevent: ${event}\ndata: {}\n\n` });
    }
    if (url.pathname === "/api/v1/communications/contacts") return route.fulfill({ json: {items: [], total: 0, unread_total: 0} });
    if (url.pathname === "/api/v1/communications/concierge/alerts") return route.fulfill({ json: { waiting: 2, overdue: 1 } });
    if (url.pathname === "/api/v1/ai-tasks") return route.fulfill({ json: [] });
    if (url.pathname === "/api/v1/notifications") {
      const items = ["admin", "other"].map(id => ({ id, title: "private marker", body: "private marker", target_type: "lead_response",
        target_id: taskId, recipient_user_id: id, event_type: "lead_response", deep_link: "/files/foreign", created_at: started }));
      return route.fulfill({ json: { items, total: 2, offset: 0, unread_counts: { general: 2 } } });
    }
    if (url.pathname === "/api/v1/notifications/admin/read") return route.fulfill({ json: {} });
    if (url.pathname.startsWith(endpoint) && state.status !== 200) return route.fulfill({ status: state.status, json: {detail:"private marker"} });
    if (url.pathname === endpoint + "/alerts") {
      const json: ResponseSummary = { now: state.now, coverage_open: true, open: state.alertCount, unclaimed: item.owner_id ? 0 : 1,
        missed: 0, urgent: 1, oldest_seconds: 64, next_id: taskId };
      return route.fulfill({ json });
    }
    if (url.pathname === endpoint) {
      const outcomes = { eligible: 5, attempted: 4, connected: 3, within_120_pct: 80, completed_after_contact: 1,
        assistant_eligible: 4, assistant_attempted: 3, assistant_accepted: 2, assistant_delivered: 1, assistant_within_120_pct: 50,
        callback_requested: 3, callback_completed: 2, callback_within_120_pct: 66.7 };
      const json: ResponsePage = { now: state.now, items: state.empty ? [] : [item], total: state.empty ? 0 : 1,
        coverage_open: true, push_enabled: false, metrics: { ...outcomes, open: 1, unclaimed: 1, missed: 2,
          oldest_seconds: 64, p50_seconds: 30, p90_seconds: 90, connected_within_120_pct: 60, connected_p50_seconds: 32,
          connected_p90_seconds: 96, push_failures: 0, sources: [{source:"google", ...outcomes}] } };
      if (state.single && json.metrics) {
        const one = { eligible: 1, attempted: 1, connected: 1, within_120_pct: 100, completed_after_contact: 1,
          assistant_eligible: 0, assistant_attempted: 0, assistant_accepted: 0, assistant_delivered: 0, assistant_within_120_pct: null,
          callback_requested: 1, callback_completed: 1, callback_within_120_pct: 100 };
        json.push_enabled = true;
        json.metrics = { ...json.metrics, ...one, push_failures: 1, connected_within_120_pct: 100, missed: 0, unclaimed: 0,
          p50_seconds: 64, p90_seconds: 64, connected_p50_seconds: 64, connected_p90_seconds: 64,
          open: 0, oldest_seconds: 0, sources: [{source:"direct", ...one}] };
      }
      return route.fulfill({ json });
    }
    if (url.pathname === endpoint + "/" + taskId && request.method() === "POST") {
      const body = request.postDataJSON();
      state.writes.push(body);
      item.version++;
      if (state.conflict) {
        item.owner_id = "other"; item.owner_name = "Test teammate"; item.allowed_actions = ["takeover"];
        return route.fulfill({ status: 409, json: {detail:"private marker"} });
      }
      item.last_event = body.action;
      item.last_event_at = state.now;
      if (body.action === "manual") state.empty = false;
      if (body.action === "claim" || body.action === "takeover") {
        item.owner_id = who!; item.acknowledged_at = state.now;
        item.allowed_actions = ["attempt", "connected", "release", "close"];
        if (item.callback_requested_at) item.allowed_actions.push("callback_done");
      }
      if (body.action === "attempt") { item.attempted_at = state.now; item.allowed_actions = ["connected", "release", "close"]; }
      if (body.action === "callback_done") { item.callback_completed_at = state.now; item.allowed_actions = ["connected", "release", "close"]; }
      if (body.action === "connected") { item.connected_at = state.now; item.allowed_actions = ["release", "close"]; }
      if (body.action === "release") { item.owner_id = null; item.allowed_actions = ["claim"]; }
      if (body.action === "close") { item.status = "closed"; item.allowed_actions = ["resume"]; }
      if (body.action === "resume") { item.status = "open"; item.allowed_actions = ["claim"]; }
      return route.fulfill({ json: { ok: true } });
    }
    state.errors.push(url.pathname);
    return route.abort();
  });
  return state;
}

const button = (page: Page, name: string) => page.getByRole("button", {name, exact:true});
async function fit(page: Page) {
  expect(await page.evaluate(() => [document.documentElement, ...document.querySelectorAll("main, main > div, aside, article")]
    .some(el => el.scrollWidth > el.clientWidth + 1))).toBe(false);
}

test("Messages opens the queue, exact file and separate truthful human actions", async ({page}, info) => {
  const f = await fixture(page);
  await page.goto(origin + "/messages");
  await page.getByRole("link", {name:"Lead Response Center"}).click();
  await expect(page).toHaveURL(origin + queue);
  await expect(page.getByText(/Backup · .*s left/)).toBeVisible();
  await expect(page.getByText("Staff needed")).toBeVisible();
  await expect(page.getByText("Assistant off")).toBeVisible();
  await expect(page.getByText(/awaiting follow-up/)).toHaveCount(0);
  await fit(page);
  await page.screenshot({path:info.outputPath("queue.png")});
  await page.getByText(/Response performance/).click();
  await expect(page.getByText(/2 missed overall/)).toBeVisible();
  await expect(page.getByText("Provider acceptance within 2 min of assistant eligibility")).toBeVisible();
  await expect(page.getByText("First human attempt within 2 min")).toBeVisible();
  await expect(page.getByText("Human conversation within 2 min")).toBeVisible();
  await expect(page.getByText("Callback within 2 min of request")).toBeVisible();
  await expect(page.getByText("Assistant · 50.0% accepted in 2 min")).toBeVisible();
  await expect(page.getByText("Callbacks · 66.7% completed in 2 min")).toBeVisible();
  await expect(page.getByText("80.0%", {exact:true})).toBeVisible();
  await expect(page.getByText("50.0%", {exact:true})).toBeVisible();
  await expect(page.getByText("66.7%", {exact:true})).toBeVisible();
  await expect(page.getByText("60.0%", {exact:true})).toBeVisible();
  await expect(page.getByText("Google · 5 eligible")).toBeVisible();
  await page.getByRole("link", {name:"Review",exact:true}).click();
  await expect(page).toHaveURL(origin + detail);
  await expect(page.getByText(/Bank statements, Owners/)).toBeVisible();
  await expect(page.getByText(/Continúe/)).toBeVisible();
  await expect(button(page,"Text")).toBeDisabled();
  await expect(button(page,"Call")).toBeDisabled();
  await expect(page.locator("a[href^='tel:'], a[href^='sms:'], a[href^='https:']")).toHaveCount(0);
  await button(page,"Claim").click();
  await expect(page.getByText("Owner · You")).toBeVisible();
  await fit(page);
  await page.screenshot({path:info.outputPath("detail.png")});
  await button(page,"Copy resume link").click();
  expect(await page.evaluate(() => Reflect.get(window, "copied"))).toBe(resume);
  await button(page,"Record attempt").click();
  await expect(page.getByText(/separately verified QC channel with permission/)).toBeVisible();
  await expect(button(page,"Confirm my attempt")).toBeVisible();
  expect(f.writes).toEqual([{action:"claim",version:1}]);
  await button(page,"Confirm my attempt").click();
  await expect(button(page,"Record attempt")).toHaveCount(0);
  await expect(page.getByText(/Backup · .*s left/)).toBeVisible();
  await button(page,"Record conversation").click();
  await button(page,"Confirm conversation").click();
  await expect(page.getByText("Conversation logged")).toBeVisible();
  await button(page,"Close task").click();
  await button(page,"Confirm close").click();
  await button(page,"Resume task").click();
  await button(page,"Confirm resume").click();
  await expect(button(page,"Claim")).toBeVisible();
  expect(f.writes.map(w=>w.action)).toEqual(["claim","attempt","connected","close","resume"]);
  expect(f.errors).toEqual([]);
});

test("real SSE reconnect refreshes the shell and bell opens only a safe, current-recipient target", async ({page}) => {
  const f = await fixture(page);
  f.reconnect = true;
  await page.goto(origin + queue);
  await expect(page.getByText("2 awaiting response · 1 unclaimed")).toBeVisible({ timeout: 5000 });
  expect(f.streams.some(id => /^ready:[0-9]+$/.test(id))).toBe(true);
  await page.getByRole("button", { name: /unread general notifications/ }).click();
  const signal = page.getByRole("dialog").getByRole("button", {name:/Lead response needed/});
  await expect(signal).toHaveCount(1);
  await expect(page.getByText(/private marker/)).toHaveCount(0);
  await signal.click();
  await expect(page).toHaveURL(origin + detail);
  await expect(button(page,"Claim")).toBeVisible();
  expect(f.writes).toEqual([]);
  await page.evaluate(() => { Object.assign(window, {actor:"broker"}); window.dispatchEvent(new Event("actor")); });
  await expect(page.getByText(/Lead response unavailable/)).toBeVisible();
  await expect(page.getByText(/awaiting response|Continúe/)).toHaveCount(0);
  await page.getByRole("button", { name: /unread general notifications/ }).click();
  await expect(page.getByText(/private marker|Lead response needed/)).toHaveCount(0);
  expect(f.errors).toEqual([]);
});

test("409 race refetches without retry and handoff requires confirmation", async ({page}) => {
  const f = await fixture(page,"exec");
  f.conflict = true;
  await page.goto(origin + queue);
  await button(page,"Claim").click();
  await expect(page.getByText(/Someone updated/)).toBeVisible();
  await expect(page.getByText("Test teammate")).toBeVisible();
  await expect(page.getByText(/Response performance|private marker/)).toHaveCount(0);
  f.conflict = false;
  await page.getByRole("link",{name:"Review next"}).click();
  await button(page,"Take over").click();
  await button(page,"Confirm takeover").click();
  await button(page,"Hand off").click();
  await button(page,"Cancel").click();
  await button(page,"Hand off").click();
  await button(page,"Confirm handoff").click();
  await expect(button(page,"Claim")).toBeVisible();
  expect(f.writes).toEqual([{action:"claim",version:1},{action:"takeover",version:2},{action:"release",version:3}]);
  expect(f.errors).toEqual([]);
});

test("revoked, disabled, malformed and foreign tasks never fall back to contacts or expose stale details", async ({page}) => {
  const f = await fixture(page);
  await page.goto(origin + detail);
  await expect(page.getByText(/Continúe/)).toBeVisible();
  f.status = 403;
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("qc:live-event",{detail:{type:"sync.required"}})));
  await expect(page.getByText(/Lead response unavailable/)).toBeVisible();
  await expect(page.getByText(/private marker|Continúe|awaiting response/)).toHaveCount(0);
  f.status = 404;
  await page.reload();
  await expect(page.getByText(/Lead response unavailable/)).toBeVisible();
  f.status = 200;
  f.reads.length = 0;
  await page.goto(origin + detail + "&intake_id=" + taskId);
  await expect(page.getByText(/Lead response unavailable/)).toBeVisible();
  expect(f.reads.some(r=>r.startsWith(endpoint+"?"))).toBe(false);
  f.item.intake_id = "12345678-8765-4098-9000-000000000002";
  await page.goto(origin + detail);
  await expect(page.getByText(/Queue unavailable/)).toBeVisible();
  await expect(page.getByText(/Continúe|private marker/)).toHaveCount(0);
  expect(f.reads.some(r=>r.includes("/contacts"))).toBe(false);
  expect(f.writes).toEqual([]);
  expect(f.errors).toEqual([]);
});

test("manual creation requires explicit review for an eligible untracked file", async ({page}) => {
  const f = await fixture(page);
  f.empty = true;
  await page.goto(origin + detail);
  await button(page,"Add to queue").click();
  expect(f.writes).toEqual([]);
  await button(page,"Confirm add").click();
  await expect(button(page,"Claim")).toBeVisible();
  expect(f.writes).toEqual([{action:"manual",version:0}]);
  expect(f.errors).toEqual([]);
});

test("single-file metrics distinguish push configuration from delivery", async ({page}, info) => {
  const f = await fixture(page);
  f.single = true;
  f.alertCount = 0;
  f.item.mode = "callback";
  f.item.source = "direct";
  f.item.kind = "callback";
  f.item.channel = null;
  f.item.last_event = "connected";
  f.item.last_event_at = now;
  f.item.callback_requested_at = started;
  f.item.callback_completed_at = f.item.attempted_at = f.item.connected_at = now;
  f.item.owner_id = "admin";
  f.item.allowed_actions = ["close", "release"];
  await page.goto(origin + queue);
  await page.getByText(/Response performance/).click();
  await expect(page.getByText(/Push configured/)).toBeVisible();
  await expect(page.getByText("1 push failure")).toBeVisible();
  await expect(page.getByText(/^1 attempt · p50/)).toBeVisible();
  await expect(page.getByText(/^1 conversation · p50/)).toBeVisible();
  await expect(page.getByText("1 eligible file")).toBeVisible();
  await expect(page.getByText(/^1 human attempt ·/)).toBeVisible();
  await expect(page.getByText(/^1 conversation · 1 submitted/)).toBeVisible();
  await expect(page.getByText(/Push enabled|Delivery confirmed/)).toHaveCount(0);
  await fit(page);
  await page.screenshot({path:info.outputPath("metrics.png")});
  f.single = false;
  await button(page,"Refresh").click();
  await expect(page.getByText(/Push off/)).toBeVisible();
  await expect(page.getByText("0 push failures")).toBeVisible();
  await expect(page.getByText(/^4 attempts · p50/)).toBeVisible();
  await expect(page.getByText(/^3 conversations · p50/)).toBeVisible();
  await expect(page.getByText("5 eligible files")).toBeVisible();
  await expect(page.getByText(/^4 human attempts ·/)).toBeVisible();
  await expect(page.getByText(/^3 conversations · 1 submitted/)).toBeVisible();
  expect(f.errors).toEqual([]);
});

test("switching file links rejects a stale response and clears the prior file actions", async ({page}) => {
  const f = await fixture(page);
  await page.goto(origin + detail);
  await expect(button(page,"Copy resume link")).toBeVisible();
  await expect(page.getByRole("link",{name:"Open file"})).toHaveAttribute("href","/files/"+taskId);
  await page.evaluate(path => {
    history.pushState({}, "", path);
    window.dispatchEvent(new Event("route"));
  },queue+"&intake_id=12345678-8765-4098-9000-000000000002");
  await expect(page.getByText(/Queue unavailable/)).toBeVisible();
  await expect(page.getByText(/Continúe|La conexión/)).toHaveCount(0);
  await expect(button(page,"Copy resume link")).toHaveCount(0);
  await expect(page.getByRole("link",{name:/Open file|Open concierge/})).toHaveCount(0);
  await expect(button(page,"Claim")).toHaveCount(0);
  expect(f.writes).toEqual([]);
  expect(f.errors).toEqual([]);
});

test("routine messages need no claim and provider status stays separate from conversation", async ({page}, info) => {
  const f = await fixture(page);
  f.item.mode = "assistant";
  f.item.assistant_status = "pending";
  await page.goto(origin + queue);
  await expect(page.getByText("Assistant first")).toBeVisible();
  await expect(page.getByText("No claim required")).toBeVisible();
  await expect(button(page,"Claim")).toHaveCount(0);
  await expect(page.getByText("Assistant pending")).toBeVisible();
  await page.screenshot({path:info.outputPath("assistant.png")});
  f.item.assistant_attempted_at = now;
  await button(page,"Refresh").click();
  await expect(page.getByText("Awaiting acceptance")).toBeVisible();
  f.item.assistant_status = "accepted";
  f.item.assistant_accepted_at = now;
  f.alertCount = 0;
  await button(page,"Refresh").click();
  await expect(page.getByText("Accepted in 1m 4s")).toBeVisible();
  await expect(page.getByText(/Delivery confirmed|Conversation logged/)).toHaveCount(0);
  f.item.assistant_status = "delivered";
  f.item.assistant_delivered_at = now;
  await button(page,"Refresh").click();
  await expect(page.getByText("Delivery confirmed")).toBeVisible();
  await page.getByRole("link",{name:"Review",exact:true}).click();
  await expect(button(page,"Take over")).toBeVisible();
  await expect(page.getByText("Conversation logged")).toHaveCount(0);
  expect(f.writes).toEqual([]);
  expect(f.errors).toEqual([]);
});

test("callback needs current owner and explicit attestation, with separate conversation", async ({page}) => {
  const f = await fixture(page);
  f.item.mode = "callback";
  f.item.channel = "callback";
  f.item.callback_requested_at = "2026-12-28T15:00:49Z";
  await page.goto(origin + detail);
  await expect(page.getByText(/Callback requested · .* ago/)).toBeVisible();
  await expect(button(page,"Record callback")).toHaveCount(0);
  await button(page,"Claim").click();
  await button(page,"Record callback").click();
  await expect(page.getByText(/I completed the requested callback/)).toBeVisible();
  await expect(page.getByText(/separately verified as active and authorized for calls/)).toBeVisible();
  await expect(page.getByText(/1951/)).toHaveCount(0);
  expect(f.writes).toEqual([{action:"claim",version:1}]);
  await button(page,"Confirm callback").click();
  await expect(page.getByText("Callback logged · 15s")).toBeVisible();
  await expect(page.getByText("Target met")).toBeVisible();
  await expect(page.getByText(/s left|Missed ·|Staff needed/)).toHaveCount(0);
  await expect(button(page,"Record conversation")).toBeVisible();
  await expect(page.getByText(/Conversation logged|Continúe/)).toHaveCount(0);
  expect(f.writes).toEqual([{action:"claim",version:1},{action:"callback_done",version:2}]);
  expect(f.errors).toEqual([]);
});

test("opt-out takes precedence over stale contact actions, guidance and old drafts", async ({page}) => {
  const f = await fixture(page);
  Object.assign(f.item, { owner_id: "admin", allowed_actions: ["attempt","connected","callback_done","release"],
    callback_requested_at: started, guidance: "Call 862.384.1951", draft: "Contact QC •1951" });
  await page.goto(origin + detail);
  await expect(button(page,"Record callback")).toBeVisible();
  await expect(page.getByText(/1951/)).toHaveCount(0);
  f.item.suppressed = true;
  await button(page,"Refresh").click();
  await expect(page.getByText("Contact blocked")).toBeVisible();
  for (const action of ["Record callback","Record conversation","Record attempt","Copy resume link"])
    await expect(button(page,action)).toHaveCount(0);
  expect(f.writes).toEqual([]);
  expect(f.errors).toEqual([]);
});

test("360 and 430 widths fit the urgent queue and file", async ({page}, info) => {
  test.skip(info.project.name !== "mobile-390");
  const f = await fixture(page);
  for (const width of [360,430]) {
    await page.setViewportSize({width,height:850});
    await page.goto(origin + queue);
    await expect(button(page,"Claim")).toBeVisible();
    await fit(page);
    await page.getByRole("link",{name:"Review next"}).click();
    await expect(page.getByText(/Bank statements, Owners/)).toBeVisible();
    await fit(page);
    await page.screenshot({path:info.outputPath("detail-"+width+".png")});
  }
  expect(f.errors).toEqual([]);
});
