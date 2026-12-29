import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { LeadPreferences, Preferences } from "../src/app/profile/notifications/preferences";

const origin = "https://lead-preferences.test";
const pagePath = "/profile/notifications";
const endpoint = "/api/v1/notifications/lead-preferences";
const initial: LeadPreferences = {
  new_leads: false, daily_report: false, channel: "both", report_hour: 18,
  email_configured: true, email_status: "off", destination: "admin@example.test",
  last_alert_at: null, last_report_at: null,
};
const enabled: Preferences = { new_leads: true, daily_report: true, channel: "both", report_hour: 18 };

test.use({
  serviceWorkers: "block",
  launchOptions: { args: ["--disable-background-networking", "--disable-quic", "--host-resolver-rules=MAP * ~NOTFOUND", "--proxy-server=http://127.0.0.1:9"] },
});

// Render the real Profile, preference form, notification center, authenticated API hooks and fetcher.
// Only identity, the router, unrelated profile cards and HTTP responses are fixtures.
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
      export const useSearchParams = () => new URLSearchParams(location.search);`,
    "next/link": "export default function Link(props) { return <a {...props}/> }",
    "@/components/CreditPullModal": "export const CreditPullModal = () => null",
    "./components/InvestorProfileDialog": "export const InvestorProfileDialog = () => null",
    "@/components/profile/MySignatureCard": "export const MySignatureCard = () => null",
    "@/components/settings/BookingPageSettingsSection": "export const YourContactDetails = () => null",
  };
  const { outputFiles } = await esbuild.build({
    stdin: { resolveDir: root, loader: "tsx", contents: `
      import { createRoot } from "react-dom/client";
      import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
      import { usePathname } from "next/navigation";
      import TopBar from "@/components/shell/TopBar";
      import GlobalSearch from "@/components/shell/GlobalSearch";
      import Profile from "@/app/profile/page";
      import Settings from "@/app/profile/notifications/page";
      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      function App() {
        const path = usePathname();
        return path.startsWith("/profile") ? <main className="content content--wide">
          {path === "/profile" ? <Profile/> : <Settings/>}</main> : <><TopBar/><GlobalSearch/></>;
      }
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
  const state = {
    preferences: { ...initial }, reads: [] as string[], writes: [] as Preferences[], marked: [] as string[],
    failRead: false, failWrite: false, pauseSave: false, release: () => {},
  };
  await page.addInitScript(value => { (window as unknown as { actor: string }).actor = value; }, actor);
  await page.routeWebSocket("**/*", ws => ws.close());
  await page.route("**/*", async route => {
    const request = route.request(), url = new URL(request.url());
    expect(url.origin).toBe(origin);
    if (url.pathname === "/app.js") return route.fulfill({ contentType: "text/javascript", body: script });
    if (url.pathname === "/app.css") return route.fulfill({ contentType: "text/css", body: css });
    if (request.isNavigationRequest()) return route.fulfill({ contentType: "text/html", body: `
      <!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      <link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>` });
    const who = request.headers().authorization?.slice(7);
    if (url.pathname === "/api/v1/auth/me") {
      const role = who === "exec" ? "loan_exec" : who === "client" ? "client" : "super_admin";
      return route.fulfill({ json: { id: who, role, email: who + "@example.test", name: "Test User", account_status: "active" } });
    }
    if (url.pathname === "/api/v1/credit/pull-access") return route.fulfill({ json: { can_run_credit: false } });
    if (url.pathname === endpoint) {
      expect(url.search).toBe("");
      expect(who).toMatch(/^(admin|other)$/);
      if (request.method() === "GET") {
        state.reads.push(who!);
        if (state.failRead) return route.fulfill({ status: 503, json: { detail: "sensitive-error" } });
        return route.fulfill({ json: who === "other" ? { ...initial, destination: "other@example.test" } : state.preferences });
      }
      expect(request.method()).toBe("PUT");
      const changes = request.postDataJSON();
      state.writes.push(changes);
      if (state.pauseSave) await new Promise<void>(resolve => { state.release = resolve; });
      if (state.failWrite) return route.fulfill({ status: 503, json: { detail: "sensitive-error" } });
      state.preferences = { ...state.preferences, ...changes,
        email_status: changes.channel !== "bell" && (changes.new_leads || changes.daily_report) ? "ready" : "off" };
      return route.fulfill({ json: state.preferences });
    }
    if (url.pathname === "/api/v1/ai-tasks") return route.fulfill({ json: [] });
    if (url.pathname === "/api/v1/search") return route.fulfill({ json: [{
      client_id: "client-1", client_name: "Sample Company",
      items: [{ id: "loan-1", kind: "loan", title: "Sample Company term loan" }],
    }] });
    if (url.pathname === "/api/v1/notifications") {
      const items = [
        { id: "example-1", title: "New QC file", deep_link: "/files/example", event_type: "qc_new_lead" },
        { id: "example-2", title: "QC daily activity", deep_link: "/admin/ai-underwriter-leads", event_type: "qc_daily_activity" },
        { id: "example-3", title: "New contact request", deep_link: "/clients/example", event_type: "qc_new_lead" },
      ].map(item => ({ ...item, created_at: "2026-12-23T23:00:00Z", read_at: null,
        body: item.event_type === "qc_daily_activity" ? "New files 3\nApplications received 2\nBookings 1" : "Example activity" }));
      return route.fulfill({ json: { items, total: items.length, offset: 0, unread_counts: { general: items.length } } });
    }
    if (/^\/api\/v1\/notifications\/example-[123]\/read$/.test(url.pathname)) {
      expect(request.method()).toBe("POST");
      state.marked.push(url.pathname);
      return route.fulfill({ json: {} });
    }
    throw new Error("Unexpected fixture request " + url.pathname);
  });
  return state;
}

const quick = (page: Page) => page.getByRole("button", { name: "Enable alerts and daily report" });
const save = (page: Page) => page.getByRole("button", { name: "Save preferences" });
const alerts = (page: Page) => page.getByRole("switch", { name: "New lead alerts" });
const report = (page: Page) => page.getByRole("switch", { name: "Daily activity report" });
const pick = (page: Page, name: string) => page.getByRole("radio", { name, exact: true });
const expectFit = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);

test("Profile opens personal settings while off, one click opts in, custom choices persist and both can be turned off", async ({ page }, info) => {
  const state = await fixture(page);
  await page.goto(origin + "/profile");
  await expect(page.getByRole("button", { name: /^Platform settings/ })).toBeVisible();
  await page.getByRole("button", { name: /^Notifications/ }).click();
  await expect(page).toHaveURL(origin + pagePath);
  await expect(page.getByRole("heading", { name: "Lead notifications" })).toBeVisible();
  await expect(quick(page)).toBeEnabled();
  await expect(alerts(page)).not.toBeChecked();
  await expect(report(page)).not.toBeChecked();
  await expect(pick(page, "Both")).toBeChecked();
  await expect(pick(page, "6 PM")).toBeChecked();
  await expect(pick(page, "8 AM")).toBeDisabled();
  await expect(page.getByText("None yet")).toHaveCount(2);
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await expect(page.getByText(/6 PM Eastern to 6 PM Eastern/)).toBeVisible();
  expect(state.writes).toEqual([]);
  await expectFit(page);
  await page.screenshot({ path: info.outputPath("off.png"), fullPage: true });

  state.pauseSave = true;
  await quick(page).click();
  await expect(page.getByText("Saving…")).toBeVisible();
  await expect(alerts(page)).toBeDisabled();
  await expect(quick(page)).toBeDisabled();
  await expect.poll(() => state.writes).toEqual([enabled]);
  state.pauseSave = false;
  state.release();
  await expect(page.getByText("Preferences saved.")).toBeVisible();
  await expect(report(page)).toBeChecked();
  await expect(alerts(page)).toBeChecked();
  await expect(save(page)).toBeDisabled();

  await page.reload();
  await expect(report(page)).toBeChecked();
  await pick(page, "8 AM").check();
  await pick(page, "Email").check();
  await alerts(page).click();
  await expect(page.getByText(/previous calendar day/)).toBeVisible();
  await save(page).click();
  await expect(page.getByText("Preferences saved.")).toBeVisible();
  expect(state.writes[1]).toEqual({ new_leads: false, daily_report: true, report_hour: 8, channel: "email" });
  await report(page).click();
  await pick(page, "Bell").check();
  await expect(page.getByText(/admin@example.test/)).toHaveCount(0);
  await save(page).click();
  await expect(page.getByText("Preferences saved.")).toBeVisible();
  expect(state.writes[2]).toEqual({ new_leads: false, daily_report: false, report_hour: 8, channel: "bell" });
  await page.reload();
  await expect(alerts(page)).not.toBeChecked();
  await expect(report(page)).not.toBeChecked();
  await expect(pick(page, "Bell")).toBeChecked();
  await expectFit(page);
});

test("unavailable reads never invent preferences, failed PUT preserves edits and retry sends only the four settings", async ({ page }) => {
  const state = await fixture(page);
  state.failRead = true;
  await page.goto(origin + pagePath);
  await expect(page.getByRole("alert")).toContainText("Could not load");
  await expect(page.getByRole("switch")).toHaveCount(0);
  state.failRead = false;
  state.preferences.destination = "unexpected@example.test";
  await page.getByRole("button", { name: "Try again" }).click();
  await expect.poll(() => state.reads.length).toBe(2);
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.locator("body")).not.toContainText("unexpected@example.test");
  state.preferences.destination = initial.destination;
  await page.getByRole("button", { name: "Try again" }).click();
  await alerts(page).click();
  state.failWrite = true;
  await save(page).click();
  await expect(page.getByRole("alert")).toContainText("Could not confirm");
  await expect(page.locator("body")).not.toContainText("sensitive-error");
  await expect(alerts(page)).toBeChecked();
  await expect(save(page)).toBeEnabled();
  state.failWrite = false;
  await save(page).click();
  await expect(page.getByText("Preferences saved.")).toBeVisible();
  const expected = { ...enabled, daily_report: false };
  expect(state.writes).toEqual([expected, expected]);
});

test("email attention and activity times in Eastern remain separate from bell delivery", async ({ page }, info) => {
  const state = await fixture(page);
  state.preferences = { ...initial, ...enabled, email_status: "unconfirmed",
    last_alert_at: "2026-07-05T00:09:00Z", last_report_at: "2026-12-23T23:00:00Z" };
  await page.goto(origin + pagePath);
  await expect(page.getByRole("alert")).toContainText("could not confirm the last email");
  await expect(page.getByText(/Jul 4, 2026.*8:09 PM EDT/)).toBeVisible();
  await expect(page.getByText(/Dec 23, 2026.*6:00 PM EST/)).toBeVisible();
  await expectFit(page);
  await page.screenshot({ path: info.outputPath("active.png"), fullPage: true });
  state.preferences.email_status = "pending";
  await page.reload();
  await expect(page.getByText("Email pending")).toBeVisible();
  state.preferences.email_status = "sent";
  await page.reload();
  await expect(page.getByText("Last email sent")).toBeVisible();
  state.preferences.email_status = "failed";
  await page.reload();
  await expect(page.getByRole("alert")).toContainText("last email failed");
  state.preferences.destination = null;
  await page.reload();
  await expect(page.getByRole("alert")).toContainText("account needs an email address");
  state.preferences.email_configured = false;
  state.preferences.email_status = "unconfigured";
  await page.reload();
  await expect(page.getByRole("alert")).toContainText("Email delivery needs setup");
  await pick(page, "Bell").check();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await save(page).click();
  await expect(page.getByText("Preferences saved.")).toBeVisible();
  expect(state.writes).toEqual([{ ...enabled, channel: "bell" }]);
});

test("a session switch clears the old email and discards the in-flight account's response", async ({ page }) => {
  const state = await fixture(page);
  state.pauseSave = true;
  await page.goto(origin + pagePath);
  await quick(page).click();
  await expect.poll(() => state.writes.length).toBe(1);
  await page.evaluate(() => {
    (window as unknown as { actor: string }).actor = "other";
    window.dispatchEvent(new Event("actor"));
  });
  await expect(page.getByText("other@example.test")).toBeVisible();
  state.release();
  await expect(page.getByText("admin@example.test")).toHaveCount(0);
  await expect(alerts(page)).not.toBeChecked();
  await expect(quick(page)).toBeEnabled();
  expect(state.reads).toEqual(["admin", "other"]);
});

for (const role of ["exec", "client"]) {
  test(role + " cannot discover or fetch another person's preferences", async ({ page }) => {
    const state = await fixture(page, role);
    await page.goto(origin + "/profile");
    await expect(page.getByRole("button", { name: /^Personal Info/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Notifications/ })).toHaveCount(0);
    await page.goto(origin + pagePath);
    await expect(page.getByRole("alert")).toContainText("super admins only");
    await expect(page.getByRole("switch")).toHaveCount(0);
    expect(state.reads).toEqual([]);
    expect(state.writes).toEqual([]);
  });
}

test("the Alerts bell opens QC file, report and contact destinations and marks only those alerts read", async ({ page }) => {
  const state = await fixture(page);
  await page.goto(origin + "/bell");
  for (const [title, destination] of [["New QC file", "/files/example"], ["QC daily activity", "/admin/ai-underwriter-leads"], ["New contact request", "/clients/example"]]) {
    await page.getByRole("button", { name: /unread (general )?notifications/ }).click();
    if (title === "QC daily activity") {
      await expect(page.getByRole("dialog").getByText(/^New files 3/)).toHaveCSS("white-space", "pre-line");
    }
    await page.getByRole("dialog").getByRole("button", { name: new RegExp(title) }).click();
    await expect(page).toHaveURL(origin + destination);
  }
  await expect.poll(() => state.marked).toEqual(["/api/v1/notifications/example-1/read", "/api/v1/notifications/example-2/read", "/api/v1/notifications/example-3/read"]);
});

test("mobile header keeps search and three notification channels in one row", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile-390");
  const state = await fixture(page);
  await page.goto(origin + "/bell");
  const bell = page.getByRole("button", { name: "3 unread notifications" });
  const search = page.getByRole("button", { name: "Search", exact: true });
  const dialog = page.getByRole("dialog");
  for (const width of [320, 390, 820]) {
    await page.setViewportSize({ width, height: 740 });
    await expect(page.getByRole("link", { name: "Funding home" })).toHaveAttribute("href", "/");
    await expect(bell).toBeVisible();
    expect((await page.locator("header.top").boundingBox())!.height).toBeLessThanOrEqual(62);
    await search.click();
    const input = dialog.getByRole("textbox", { name: "Search" });
    await expect(input).toBeFocused();
    expect((await dialog.boundingBox())!.width).toBeGreaterThanOrEqual(width - 24);
    await input.fill("Sample");
    await expect(dialog.getByText("Sample Company term loan")).toBeVisible();
    await dialog.getByRole("button", { name: "Clear search" }).click();
    await expect(input).toHaveValue("");
    await dialog.getByRole("button", { name: "Close search" }).click();
    await bell.click();
    for (const channel of ["SMS", "Email", "Alerts"]) {
      const button = dialog.getByRole("group", { name: "Notification channels" }).getByRole("button", { name: new RegExp(channel) });
      await button.click();
      await expect(button).toHaveAttribute("aria-pressed", "true");
    }
    await expect(dialog.getByText("QC daily activity")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await dialog.getByRole("button", { name: "Close alerts" }).click();
  }
  expect(state.marked).toEqual([]);
});
