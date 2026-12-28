import { expect, test, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import path from "node:path";
import type { AuditBusinessScope, ClientAccessDirectoryRow } from "../src/lib/types";

// Render the real Settings directory, drawers, query hooks and styles. All
// requests stay on a synthetic origin, including invitations and account edits.
const origin = "https://people-access.test";
const clientPath = "/admin/client-access";
const employee = {
  id: "employee-1", name: "Riley Green", role: "broker", email: "riley@north.example.test",
  login_state: "active", account_status: "active", account_types: ["funding"],
  phone: null, referral_partner_company_id: null, referral_partner_company_name: null,
};
const client: ClientAccessDirectoryRow = {
  subject_kind: "client", subject_id: "client-1", client_id: "client-1", user_id: "login-1",
  client_name: "Morgan Green", email: "morgan@fleet.example.test", phone: null,
  businesses: ["North Valley Logistics LLC"], origin: "public_site", login_state: "active",
  account_status: "active", account_types: ["funding"], file_count: 2, last_active_at: null, status: "active",
};
const intake: ClientAccessDirectoryRow = {
  ...client, subject_kind: "intake", subject_id: "intake-2", client_id: null, user_id: null,
  client_name: "Taylor Lake", email: "taylor@orchard.example.test", businesses: ["Orchard Produce"],
  login_state: "no_login", account_types: [], account_status: null, file_count: 1, status: "draft",
};
let script: Buffer;
let css: Buffer;

test.beforeAll(async () => {
  const root = process.cwd();
  const require = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(require.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const mocks: Record<string, string> = {
    "next/link": 'export default "a";',
    "@/lib/consoleAuth": `
      const getToken = async () => "synthetic-session";
      export const visualQaUser = () => "admin@example.test";
      export const useConsoleAuth = () => ({ isLoaded: true, isSignedIn: true, userId: "admin", sessionId: "test", getToken });
    `,
  };
  const result = await esbuild.build({
    stdin: { resolveDir: root, loader: "tsx", contents: `
      import {createRoot} from "react-dom/client";
      import {QueryClientProvider, QueryClient} from "@tanstack/react-query";
      import "@/app/globals.css";
      import "@/app/app-extras.css";
      import {PeopleAccessSection} from "@/components/settings/PeopleAccessSection";
      import {useCurrentUser} from "@/hooks/useApi";
      const cache = new QueryClient({defaultOptions:{queries:{retry:false}}});
      const params = new URLSearchParams(location.search);
      function Settings() {
        const {data} = useCurrentUser();
        return <main className="content content--wide" data-user={data?.id}><div className="grid">
            <PeopleAccessSection initialClientId={params.get("client_id")} initialType={params.get("type") ?? "all"} />
          </div></main>;
      }
      createRoot(document.getElementById("root")).render(
        <QueryClientProvider client={cache}><Settings /></QueryClientProvider>
      );
    ` },
    write: false, outfile: "fixture.js", bundle: true, platform: "browser", format: "iife", jsx: "automatic",
    alias: { "@": path.join(root, "src") },
    loader: { ".module.css": "local-css", ".woff2": "dataurl", ".svg": "dataurl" },
    define: { "process.env": JSON.stringify({ NODE_ENV: "production", NEXT_PUBLIC_API_URL: origin }) },
    plugins: [{ name: "synthetic-session", setup(build: any) {
      build.onResolve({ filter: /.*/ }, ({ path: name }: { path: string }) =>
        name in mocks ? { path: name, namespace: "fixture" } : undefined);
      build.onLoad({ filter: /.*/, namespace: "fixture" }, ({ path: name }: { path: string }) =>
        ({ contents: mocks[name], resolveDir: root, loader: "tsx" }));
    } }],
  });
  const asset = (suffix: string) => Buffer.from(result.outputFiles.find((file: { path: string }) => file.path.endsWith(suffix)).contents);
  script = asset(".js");
  const tailwind = require("tailwindcss/loadConfig")(path.join(root, "tailwind.config.ts"));
  const processor = require("postcss")([require("tailwindcss")(tailwind)]);
  css = Buffer.from((await processor.process(asset(".css"), { from: "fixture.css" })).css);
});

async function fixture(page: Page, { query = "", paged = false, role = "super_admin", status = "active" } = {}) {
  const member = structuredClone(employee);
  const account = structuredClone(client);
  const applicants = [account, structuredClone(intake)];
  if (paged) {
    for (let i = 3; i <= 51; i++) applicants.push({
      ...intake, subject_id: "intake-" + i, client_name: "Applicant " + i, email: "applicant" + i + "@example.test",
    });
  }
  const state = {
    account, reads: [] as string[],
    mutations: [] as { method: string; path: string; body: Record<string, unknown> }[],
    scopeIds: [] as string[],
    loanScopeIds: [] as string[],
    portalEnabled: false,
    facilities: [] as Array<{ id: string; label: string; profile_id: string; status: string }>,
    scopes: [
      { profile_id: "profile-1", dealer_id: null, business_name: "North Valley Logistics LLC", source_kind: "intake", vertical: "mca" },
      { profile_id: "profile-2", dealer_id: "dealer-2", business_name: "North Valley Leasing", source_kind: "intake", vertical: "main_street" },
      { profile_id: null, dealer_id: "dealer-3", business_name: "Valley Motors", source_kind: "dealer", vertical: "main_street" },
    ] as Pick<AuditBusinessScope, "profile_id" | "dealer_id" | "business_name" | "source_kind" | "vertical">[],
    failLoad: false, failSave: false,
  };
  await page.route("**/*", async route => {
    const request = route.request();
    const { origin: host, pathname, searchParams } = new URL(request.url());
    if (host !== origin) return route.abort();
    if (pathname === "/fixture.js") return route.fulfill({ contentType: "application/javascript", body: script });
    if (pathname === "/fixture.css") return route.fulfill({ contentType: "text/css", body: css });
    if (pathname === "/favicon.ico") return route.fulfill({ status: 204 });
    if (pathname === "/settings") return route.fulfill({
      contentType: "text/html",
      body: '<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script>',
    });
    const path = pathname.replace(/^\/api\/v1/, "");
    const method = request.method();
    expect(request.headers().authorization).toBe("Bearer synthetic-session");
    if (method === "GET") {
      state.reads.push(path);
      if (path === "/auth/me") return route.fulfill({ json: {
        id: "admin", email: "admin@example.test", role, account_status: status,
        consoles: [{ key: "audit", url: "https://audit.example.test/?private=not-forwarded" }],
      } });
      if (path === "/users") return route.fulfill({ json: [member,
        { ...member, role: "client", id: account.user_id, name: account.client_name, email: account.email },
      ] });
      if (path === "/users/referral-companies") return route.fulfill({ json: [] });
      if (path === "/dealer-os/admin/prospect-access") return route.fulfill({ json: { items: [] } });
      if (path === clientPath) {
        const q = searchParams.get("q")?.toLowerCase() || "";
        const product = searchParams.get("account_type");
        const status = searchParams.get("login_state");
        const source = searchParams.get("source");
        const filtered = applicants.filter(row =>
          [row.client_name, row.email, ...row.businesses].join(" ").toLowerCase().includes(q) &&
          (!product || row.account_types.some(value => value === product)) &&
          (!status || row.login_state === status) && (!source || row.origin === source));
        const page = Number(searchParams.get("page"));
        const size = Number(searchParams.get("page_size"));
        return route.fulfill({ json: {
          items: filtered.slice((page - 1) * size, page * size), total: filtered.length,
          page, page_size: size, sources: ["public_site"],
        } });
      }
      const subject = applicants.find(row => path === `${clientPath}/subjects/${row.subject_kind}/${row.subject_id}`);
      if (subject) {
        if (state.failLoad) return route.fulfill({ status: 403, json: { detail: "Access record unavailable" } });
        return route.fulfill({ json: {
          subject, entitlements: subject.account_types.map(product => ({ product, enabled: true })),
          audit_scopes: !subject.user_id ? [] : state.scopes.map(scope => ({
            ...scope, source_id: scope.dealer_id, bucket_id: null,
            enabled_for_user: state.scopeIds.includes(scope.profile_id ?? scope.dealer_id!),
          })),
          invitation_status: null, invitation_error: null, access_history: [],
          loan_facility_ids: state.loanScopeIds, available_loan_facilities: state.facilities, loan_portal_enabled: state.portalEnabled,
        } });
      }
    } else {
      const body = request.postDataJSON();
      state.mutations.push({ method, path, body });
      if (state.failSave) return route.fulfill({ status: 409, json: { detail: "This access change was denied" } });
      if (path === "/users/" + member.id && method === "PATCH") return route.fulfill({ json: Object.assign(member, body) });
      const invite = method === "POST" && path === clientPath + "/invite";
      const revoke = method === "POST" && path === clientPath + "/users/login-1/revoke-sessions";
      const update = method === "PATCH" && path === clientPath + "/users/login-1";
      if (invite || revoke || update) {
        const row = invite ? applicants[1] : account;
        if (invite) Object.assign(row, { user_id: "login-2", login_state: "invited", account_status: "active" });
        if (update) {
          row.account_status = row.login_state = body.account_status;
          if (body.loan_facility_ids) state.loanScopeIds = body.loan_facility_ids;
          if (body.account_types.includes("audit") && body.account_status === "active") {
            state.scopeIds = [...body.audit_profile_ids, ...body.audit_dealer_ids];
          }
        }
        if (!revoke) row.account_types = body.account_types;
        return route.fulfill({ json: {
          ...row, invitation_sent: invite, clerk_synced: true, sessions_revoked: revoke || row.account_status === "suspended",
          audit_scope_ids: state.scopeIds.filter(id => !id.startsWith("dealer-")),
          audit_dealer_ids: state.scopeIds.filter(id => id.startsWith("dealer-")),
          loan_facility_ids: state.loanScopeIds,
        } });
      }
    }
    throw new Error("Unexpected fixture request " + method + " " + path);
  });
  await page.goto(origin + "/settings" + query);
  await expect(page.locator("main")).toHaveAttribute("data-user", "admin");
  return state;
}

const manage = (page: Page, name: string) => page.getByRole("button", { name: "Manage " + name, exact: true });
const clientDialog = (page: Page) => page.getByRole("dialog", { name: "Manage client access" });
const reviewDialog = (page: Page) => page.getByRole("dialog", { name: "Review before running" });
const product = (page: Page, name: string) => clientDialog(page).getByRole("button", { name, exact: true });

async function checkWidth(page: Page) {
  const issues = await page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const errors = [];
    if (document.documentElement.scrollWidth > width + 1) errors.push("Page overflows the viewport");
    for (const element of document.querySelectorAll<HTMLElement>('[role="dialog"]')) {
      const rect = element.getBoundingClientRect();
      if (rect.left < -1 || rect.right > width + 1 || element.scrollWidth > rect.width + 1) errors.push("Drawer overflows the viewport");
    }
    return errors;
  });
  expect(issues).toEqual([]);
}

test("client deep links never open directory data outside an active super-admin session", async ({ page }) => {
  for (const account of [{ role: "loan_exec" }, { role: "client" }, { status: "suspended" }]) {
    const state = await fixture(page, { ...account, query: "?client_id=client-1" });
    await expect(page.getByRole("table")).toHaveCount(0);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(state.reads).toEqual(["/auth/me"]);
    await page.unrouteAll({ behavior: "wait" });
  }
});

test("one table searches employees and clients together and filters by type, status, and rights", async ({ page }, info) => {
  const { mutations } = await fixture(page);
  const directory = page.getByRole("table", { name: "People & access" });
  await expect(directory).toHaveCount(1);
  await expect(directory).toContainText(employee.name);
  await expect(directory).toContainText(client.client_name);
  await expect(manage(page, client.client_name)).toHaveCount(1);
  await expect(directory).toContainText(intake.client_name);
  await checkWidth(page);
  await page.screenshot({ path: info.outputPath("people.png"), animations: "disabled" });
  const search = page.getByRole("searchbox", { name: "Search people" });
  await search.fill("green");
  await expect(directory).not.toContainText(intake.client_name);
  await expect(directory).toContainText(employee.name);
  await expect(directory).toContainText(client.client_name);
  const group = page.getByRole("combobox", { name: "Person type" });
  await group.selectOption("team");
  await expect(directory).not.toContainText(client.client_name);
  await expect(directory).toContainText(employee.name);
  await group.selectOption("client");
  await expect(directory).not.toContainText(employee.name);
  await expect(directory).toContainText(client.client_name);
  await search.clear();
  await page.getByRole("combobox", { name: "Login status" }).selectOption("no_login");
  await expect(directory).toContainText(intake.client_name);
  await expect(directory).not.toContainText(client.client_name);
  await page.getByRole("combobox", { name: "Login status" }).selectOption("all");
  await page.getByRole("combobox", { name: "Access rights" }).selectOption("funding");
  await expect(directory).toContainText(client.client_name);
  await expect(directory).not.toContainText(intake.client_name);
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(directory).toContainText(employee.name);
  await page.getByRole("combobox", { name: "Origin" }).selectOption("public_site");
  await expect(directory).not.toContainText(employee.name);
  await expect(directory).toContainText(client.client_name);
  expect(mutations).toEqual([]);
});

test("Find client focuses the shared search without starting a team invitation", async ({ page }) => {
  const { mutations } = await fixture(page, { query: "?type=team" });
  await expect(manage(page, employee.name)).toBeVisible();
  await page.getByRole("button", { name: "Find client" }).click();
  const search = page.getByRole("searchbox", { name: "Search people" });
  await expect(search).toBeFocused();
  await expect(page.getByRole("combobox", { name: "Person type" })).toHaveValue("client");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(manage(page, employee.name)).toHaveCount(0);
  await expect(manage(page, intake.client_name)).toBeVisible();
  await search.fill("fleet.example.test");
  await expect(manage(page, client.client_name)).toBeVisible();
  await expect(manage(page, intake.client_name)).toHaveCount(0);
  await page.getByText(client.client_name, { exact: true }).click();
  await expect(clientDialog(page).getByLabel("Email", { exact: true })).toHaveValue(client.email!);
  expect(mutations).toEqual([]);
});

test("server pagination reaches the last client and changing search resets the page", async ({ page }) => {
  await fixture(page, { paged: true });
  await expect(manage(page, employee.name)).toBeVisible();
  await expect(manage(page, "Applicant 51")).toHaveCount(0);
  await page.getByRole("button", { name: /next/i }).click();
  await expect(manage(page, "Applicant 51")).toBeVisible();
  await expect(manage(page, employee.name)).toHaveCount(0);
  await page.getByRole("searchbox", { name: "Search people" }).fill("north valley");
  await expect(manage(page, client.client_name)).toBeVisible();
  await expect(manage(page, "Applicant 51")).toHaveCount(0);
  await expect(manage(page, employee.name)).toHaveCount(0);
});

test("employee and invite actions keep team roles separate from client product access", async ({ page }, info) => {
  const { mutations } = await fixture(page);
  await page.getByRole("button", { name: "Invite team member" }).click();
  await expect(page.getByRole("radiogroup", { name: "Access role" })).toBeVisible();
  await page.screenshot({ path: info.outputPath("team-invite.png"), animations: "disabled" });
  await page.getByRole("button", { name: "Cancel" }).click();
  await manage(page, employee.name).click();
  const drawer = page.getByRole("dialog", { name: employee.name });
  await expect(drawer.getByRole("combobox", { name: "Access profile" })).toHaveValue("broker");
  await expect(drawer.getByRole("button", { name: "Audit", exact: true })).toBeDisabled();
  await drawer.getByRole("button", { name: "Field Desk", exact: true }).click();
  await checkWidth(page);
  await page.screenshot({ path: info.outputPath("team-drawer.png"), animations: "disabled" });
  await drawer.getByRole("button", { name: "Save access" }).click();
  await expect(drawer).toContainText("Member access updated.");
  expect(mutations).toEqual([{
    method: "PATCH", path: "/users/" + employee.id,
    body: expect.objectContaining({ role: "broker", account_types: ["funding", "field_desk"] }),
  }]);
});

test("only reviewed businesses are granted, retained after refetch and then revoked", async ({ page }, info) => {
  const { mutations } = await fixture(page);
  await manage(page, client.client_name).click();
  const drawer = clientDialog(page);
  await expect(drawer.getByRole("combobox", { name: "Access profile" })).toHaveCount(0);
  await expect(product(page, "Funding")).toHaveAttribute("aria-pressed", "true");
  await expect(product(page, "Audit")).toHaveAttribute("aria-pressed", "false");
  await product(page, "Audit").click();
  await page.screenshot({ path: info.outputPath("client-products.png"), animations: "disabled" });
  const review = drawer.getByRole("button", { name: "Review changes" });
  await expect(review).toBeDisabled();
  await expect(drawer.getByText("Choose at least one business to enable Audit.", { exact: false })).toBeVisible();
  const profile = drawer.getByRole("checkbox", { name: /North Valley Logistics/ });
  const other = drawer.getByRole("checkbox", { name: /North Valley Leasing/ });
  await expect(drawer.getByRole("checkbox", { name: /Valley Motors/ })).toBeDisabled();
  await profile.check();
  await expect(review).toBeEnabled();
  await other.check();
  await checkWidth(page);
  await page.screenshot({ path: info.outputPath("client-drawer.png"), animations: "disabled" });
  await review.click();
  await expect(reviewDialog(page)).toContainText("2 explicitly selected");
  await expect(reviewDialog(page)).not.toContainText("Valley Motors");
  await checkWidth(page);
  await page.screenshot({ path: info.outputPath("client-review.png"), animations: "disabled" });
  expect(mutations).toEqual([]);
  const apply = reviewDialog(page).getByRole("button", { name: "Apply changes" });
  const reason = reviewDialog(page).getByLabel("Reason for change");
  await expect(reason).toBeInViewport({ ratio: 1 });
  await expect(apply).toBeDisabled();
  await reason.fill("  OK ");
  await expect(apply).toBeDisabled();
  await reason.fill("Enable two businesses");
  await reviewDialog(page).getByRole("button", { name: "Back" }).click();
  await expect(drawer.getByLabel("Reason for change")).toHaveValue("Enable two businesses");
  await review.click();
  await expect(reason).toHaveValue("Enable two businesses");
  await apply.click();
  const done = page.getByRole("dialog", { name: "Access updated" }).getByRole("button", { name: "Done" });
  await done.click();
  expect(mutations).toEqual([{
    method: "PATCH", path: clientPath + "/users/login-1",
    body: { account_types: ["funding", "audit"], account_status: "active", audit_profile_ids: ["profile-1", "profile-2"],
      audit_dealer_ids: [], reason: "Enable two businesses" },
  }]);
  await manage(page, client.client_name).click();
  await expect(profile).toBeChecked();
  await expect(other).toBeChecked();
  await expect(drawer).toContainText("already enabled");
  await expect(review).toBeDisabled();
  await product(page, "Audit").click();
  await expect(review).toBeEnabled();
  await drawer.getByLabel("Reason for change").fill("Keep Funding only");
  await review.click();
  await expect(reviewDialog(page)).toContainText("Assignments retained");
  await apply.click();
  await done.click();
  expect(mutations).toHaveLength(2);
  expect(mutations[1]).toEqual({
    method: "PATCH", path: clientPath + "/users/login-1",
    body: { account_types: ["funding"], account_status: "active", audit_profile_ids: [],
      audit_dealer_ids: [], reason: "Keep Funding only" },
  });
});

test("the MCA drawer opens Review without hunting for a reason and keeps confirmation visible", async ({ page }, info) => {
  if (info.project.name === "desktop-1440") await page.setViewportSize({ width: 1868, height: 1203 });
  const state = await fixture(page);
  state.scopes = [{ ...state.scopes[0], business_name: "Example Diagnostic Imaging and Therapy Services LLC" }];
  await manage(page, client.client_name).click();
  const drawer = clientDialog(page);
  await product(page, "Audit").click();
  const business = drawer.getByRole("checkbox", { name: /Example Diagnostic/ });
  await drawer.getByRole("button", { name: "Choose businesses" }).click();
  await expect(business).toBeFocused();
  await business.check();
  const review = drawer.getByRole("button", { name: "Review changes" });
  await expect(review).toBeEnabled();
  await expect(review).toBeInViewport({ ratio: 1 });
  for (const title of [drawer.getByText(/Example Diagnostic/).first(), drawer.getByText("Suspend login", { exact: true })]) {
    expect(await title.evaluate(el => el.nextElementSibling!.getBoundingClientRect().top >= el.getBoundingClientRect().bottom)).toBe(true);
  }
  await page.screenshot({ path: info.outputPath("enable-audit.png"), animations: "disabled" });
  await review.click();
  const panel = reviewDialog(page);
  const reason = panel.getByLabel("Reason for change");
  const apply = panel.getByRole("button", { name: "Apply changes" });
  await expect(reason).toBeInViewport({ ratio: 1 });
  await expect(apply).toBeInViewport({ ratio: 1 });
  await expect(apply).toBeDisabled();
  await expect(panel.locator(".drawer-b")).toHaveJSProperty("scrollTop", 0);
  await panel.getByText("1 explicitly selected").scrollIntoViewIfNeeded();
  await expect(reason).toBeInViewport({ ratio: 1 });
  await checkWidth(page);
  await page.screenshot({ path: info.outputPath("review-audit.png"), animations: "disabled" });
  await reason.fill("Enable banking for the approved company");
  await apply.click();
  await expect(page.getByRole("dialog", { name: "Access updated" })).toBeVisible();
  expect(state.mutations).toHaveLength(1);
  expect(state.mutations[0].body).toMatchObject({ account_types: ["funding", "audit"], audit_profile_ids: ["profile-1"] });
});

test("one owner can search and grant many businesses while unrelated identical names stay separate", async ({ page }, info) => {
  const state = await fixture(page);
  state.account.account_types = ["funding", "audit"];
  state.scopes = Array.from({ length: 18 }, (_, i) => ({
    ...state.scopes[0],
    business_name: i < 3 ? "Example Trucking LLC" : i === 17 ? "Extended " + "Business".repeat(20) : "Store " + i,
    profile_id: "file-" + i, dealer_id: i < 2 ? "dealer-shared" : null,
  }));
  const previous = Array.from({ length: 13 }, (_, i) => "file-" + (i + 3));
  state.scopeIds = previous;
  await manage(page, client.client_name).click();
  const drawer = clientDialog(page);
  const search = drawer.getByRole("searchbox", { name: "Find a business" });
  await search.fill("trucking");
  const list = drawer.getByRole("group", { name: "Audit businesses" });
  await expect(list.getByRole("checkbox")).toHaveCount(2);
  await list.getByRole("checkbox", { name: /FILE-0.*FILE-1/ }).check();
  await expect(list.getByRole("checkbox", { name: /FILE-2/ })).not.toBeChecked();
  await search.fill("extended");
  await list.getByRole("checkbox", { name: /Extended/ }).check();
  await checkWidth(page);
  await search.clear();
  await drawer.getByRole("button", { name: "Selected only" }).click();
  await expect(list.getByRole("checkbox")).toHaveCount(15);
  await page.screenshot({ path: info.outputPath("many-businesses.png"), animations: "disabled" });
  await drawer.getByRole("button", { name: "Review changes" }).click();
  const review = reviewDialog(page);
  await expect(review).toContainText("15 explicitly selected");
  await expect(review).not.toContainText("FILE-2");
  await expect(review.locator(".drawer-b")).toHaveJSProperty("scrollTop", 0);
  await review.getByText(/Extended/).scrollIntoViewIfNeeded();
  await checkWidth(page);
  const reason = review.getByLabel("Reason for change");
  const apply = review.getByRole("button", { name: "Apply changes" });
  await expect(reason).toBeInViewport({ ratio: 1 });
  await expect(apply).toBeInViewport({ ratio: 1 });
  await reason.fill("Owner approved two additional companies");
  await apply.click();
  await expect(page.getByRole("dialog", { name: "Access updated" })).toContainText("15 businesses");
  expect(state.mutations[0].body.audit_profile_ids).toEqual(["file-0", "file-1", ...previous, "file-17"]);
});

test("missing workspaces and missing business files have visible next steps without inferred grants", async ({ page }) => {
  const state = await fixture(page);
  state.scopes = [];
  await manage(page, client.client_name).click();
  const drawer = clientDialog(page);
  const review = drawer.getByRole("button", { name: "Review changes" });
  await product(page, "Funding").click();
  await expect(drawer).toContainText("Select Funding, Audit or Loans");
  await expect(review).toBeDisabled();
  await product(page, "Audit").click();
  await expect(drawer).toContainText("Link a business file first or turn off Audit.");
  await expect(review).toBeDisabled();
  await drawer.getByRole("button", { name: "Business options" }).click();
  const link = drawer.getByRole("link", { name: "Add a business" });
  await expect(link).toBeFocused();
  await expect(link).toHaveAttribute("href", "https://audit.example.test/?addBusiness=1");
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  expect(state.mutations).toEqual([]);
});

test("suspending and restoring a login preserves its assigned business", async ({ page }) => {
  const state = await fixture(page);
  state.account.account_types = ["audit"];
  state.scopeIds = ["dealer-3"];
  for (const suspended of [true, false]) {
    await manage(page, client.client_name).click();
    const drawer = clientDialog(page);
    await expect(product(page, "Funding")).toHaveAttribute("aria-pressed", "false");
    await expect(drawer.getByRole("checkbox", { name: /Valley Motors/ })).toBeChecked();
    const toggle = drawer.getByRole("checkbox", { name: /Suspend login/ });
    await expect(toggle).toBeChecked({ checked: !suspended });
    await toggle.setChecked(suspended);
    const reason = suspended ? "Temporary hold" : "Approved restoration";
    await drawer.getByLabel("Reason for change").fill(reason);
    await drawer.getByRole("button", { name: "Review changes" }).click();
    await reviewDialog(page).getByRole("button", { name: suspended ? "Suspend login" : "Apply changes" }).click();
    await page.getByRole("button", { name: "Done" }).click();
    expect(state.mutations.at(-1)).toEqual({
      method: "PATCH", path: clientPath + "/users/login-1",
      body: { account_types: ["audit"], account_status: suspended ? "suspended" : "active", reason,
        audit_profile_ids: [], audit_dealer_ids: ["dealer-3"] },
    });
  }
  expect(state.mutations).toHaveLength(2);
});

test("deep link fetches the named client and rejects stale permissions before a write", async ({ page }) => {
  const state = await fixture(page, { query: "?type=client&client_id=client-1" });
  const drawer = clientDialog(page);
  await expect(drawer).toContainText(client.client_name);
  await drawer.getByRole("checkbox", { name: /Suspend login/ }).check();
  await drawer.getByLabel("Reason for change").fill("Temporary pause");
  await drawer.getByRole("button", { name: "Review changes" }).click();
  state.account.account_types = ["audit"];
  state.scopeIds = ["profile-1"];
  await reviewDialog(page).getByRole("button", { name: /suspend|apply changes/i }).click();
  await expect(page.getByText(/Access changed while you were editing/)).toBeVisible();
  expect(state.mutations).toEqual([]);
  await page.getByRole("button", { name: "Reload access" }).click();
  await expect(product(page, "Funding")).toHaveAttribute("aria-pressed", "false");
  await expect(product(page, "Audit")).toHaveAttribute("aria-pressed", "true");
  await expect(drawer.getByLabel("Reason for change")).toHaveValue("");
});

test("detail and save failures stay visible and recover without leaking to another person", async ({ page }) => {
  const state = await fixture(page);
  state.failLoad = true;
  await manage(page, client.client_name).click();
  const drawer = clientDialog(page);
  await expect(drawer).toContainText("Access record unavailable");
  await expect(product(page, "Funding")).toHaveCount(0);
  state.failLoad = false;
  await drawer.getByRole("button", { name: "Retry" }).click();
  await drawer.getByLabel("Reason for change").fill("End existing sessions");
  await drawer.getByRole("button", { name: "Revoke sessions" }).click();
  state.failSave = true;
  const confirm = reviewDialog(page).getByRole("button", { name: "Revoke sessions" });
  await confirm.click();
  await expect(reviewDialog(page)).toContainText("This access change was denied");
  state.failSave = false;
  await confirm.click();
  await page.getByRole("button", { name: "Done" }).click();
  const revoke = { method: "POST", path: clientPath + "/users/login-1/revoke-sessions", body: { reason: "End existing sessions" } };
  expect(state.mutations).toEqual([revoke, revoke]);
  await manage(page, intake.client_name).click();
  await expect(drawer.getByLabel("Reason for change")).toHaveValue("");
  await expect(drawer).not.toContainText("This access change was denied");
  await expect(drawer.getByRole("button", { name: "Revoke sessions" })).toHaveCount(0);
  await expect(product(page, "Funding")).toHaveAttribute("aria-pressed", "false");
  await product(page, "Funding").click();
  await drawer.getByLabel("Reason for change").fill("Invite from intake");
  await drawer.getByRole("button", { name: "Review changes" }).click();
  expect(state.mutations).toHaveLength(2);
  await reviewDialog(page).getByRole("button", { name: "Create and invite" }).click();
  await expect(page.getByRole("dialog", { name: "Access updated" })).toContainText("Accepted by provider");
  expect(state.mutations[2]).toMatchObject({ method: "POST", path: clientPath + "/invite",
    body: { subject_kind: "intake", subject_id: intake.subject_id, email: intake.email, account_types: ["funding"],
      audit_profile_ids: [], reason: "Invite from intake" } });
});


test("Loans access requires explicit facilities and shows rollout status before confirmation", async ({ page }) => {
  const state = await fixture(page);
  state.facilities = [
    { id: "facility-one", label: "Operating loan · ABC12345", profile_id: "profile-1", status: "closed" },
    { id: "facility-two", label: "Equipment loan · XYZ12345", profile_id: "profile-1", status: "closed" },
  ];
  await manage(page, client.client_name).click();
  const drawer = clientDialog(page);
  await product(page, "Loans").click();
  const review = drawer.getByRole("button", { name: "Review changes" });
  await expect(review).toBeDisabled();
  await expect(drawer).toContainText("Portal rollout is off");
  await drawer.getByRole("checkbox", { name: /Operating loan/ }).check();
  await expect(drawer.getByRole("checkbox", { name: /Equipment loan/ })).not.toBeChecked();
  await product(page, "Funding").click();
  await expect(review).toBeEnabled();
  await review.click();
  const panel = reviewDialog(page);
  await expect(panel).toContainText("Operating loan");
  await expect(panel).toContainText("Customer entry remains unavailable");
  await expect(panel).not.toContainText("Equipment loan");
  await panel.getByLabel("Reason for change").fill("Enable servicing for the approved operating loan");
  await panel.getByRole("button", { name: "Apply changes" }).click();
  await expect(page.getByRole("dialog", { name: "Access updated" })).toBeVisible();
  expect(state.mutations).toHaveLength(1);
  expect(state.mutations[0].body).toMatchObject({ account_types: ["loans"], loan_facility_ids: ["facility-one"] });
});

test("adding Loans shows both workspaces and only grants the selected loan", async ({ page }) => {
  const state = await fixture(page);
  state.portalEnabled = true;
  state.facilities = [
    { id: "facility-one", label: "Operating loan", profile_id: "profile-1", status: "closed" },
    { id: "facility-two", label: "Equipment loan", profile_id: "profile-1", status: "closed" },
  ];
  await manage(page, client.client_name).click();
  const drawer = clientDialog(page);
  await product(page, "Loans").click();
  await expect(drawer).not.toContainText("Portal rollout is off");
  await expect(drawer).toContainText("Select the closed loans this customer can manage.");
  await drawer.getByRole("checkbox", { name: /Operating loan/ }).check();
  await checkWidth(page);
  const summary = "Funding for files and applications. Loans for payment schedules and support.";
  await expect(drawer).toContainText(summary);
  await drawer.getByRole("button", { name: "Review changes" }).click();
  const panel = reviewDialog(page);
  await expect(panel).toContainText(summary);
  await expect(panel).toContainText("Operating loan");
  await expect(panel).not.toContainText("Equipment loan");
  await panel.getByLabel("Reason for change").fill("Enable servicing for the operating loan");
  await panel.getByRole("button", { name: "Apply changes" }).click();
  await expect(page.getByRole("dialog", { name: "Access updated" })).toBeVisible();
  expect(state.mutations).toHaveLength(1);
  expect(state.mutations[0].body).toMatchObject({ account_types: ["funding", "loans"], loan_facility_ids: ["facility-one"] });
});

test("Loans scope can remove an unavailable saved assignment without losing other capabilities", async ({ page }) => {
  const state = await fixture(page);
  state.account.account_types = ["funding", "loans"];
  state.loanScopeIds = ["facility-old", "facility-one"];
  state.facilities = [{ id: "facility-one", label: "Operating loan", profile_id: "profile-1", status: "closed" }];
  await manage(page, client.client_name).click();
  const drawer = clientDialog(page);
  await drawer.getByRole("checkbox", { name: /Unavailable loan/ }).click();
  await expect(drawer.getByRole("checkbox", { name: /Unavailable loan/ })).toHaveCount(0);
  await drawer.getByRole("button", { name: "Review changes" }).click();
  const panel = reviewDialog(page);
  await panel.getByLabel("Reason for change").fill("Remove a reassigned facility");
  await panel.getByRole("button", { name: "Apply changes" }).click();
  await expect(page.getByRole("dialog", { name: "Access updated" })).toBeVisible();
  expect(state.mutations[0].body).toMatchObject({ account_types: ["funding", "loans"], loan_facility_ids: ["facility-one"] });
});
