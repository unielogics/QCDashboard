import { expect, test, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import path from "node:path";

const origin = "https://team-partner-enrollment.test";
const cpaId = "00000000-0000-4000-8000-000000000001";
const brokerId = "00000000-0000-4000-8000-000000000002";
const generalId = "00000000-0000-4000-8000-000000000003";
const eligibleOwnerFirmId = "00000000-0000-4000-8000-000000000005";
const memberId = "00000000-0000-4000-8000-000000000004";
const companies = [
  { id: cpaId, name: "North Tax Advisors", kind: "referral_partner", portal_type: "accountant", signed: false },
  { id: brokerId, name: "River Brokerage", kind: "referral_partner", portal_type: "broker", signed: true },
  { id: generalId, name: "General Partner", kind: "referral_partner", portal_type: "partner", signed: true, can_enroll_owner: false },
  { id: eligibleOwnerFirmId, name: "Registered Referral Firm LLC", kind: "referral_partner", portal_type: "partner", signed: false, can_enroll_owner: true },
];
const member = {
  id: memberId, name: "Avery Example", email: "avery@example.test", phone: null,
  role: "dealer_partner", account_status: "active", login_state: "active", account_types: [],
  referral_partner_company_id: null, referral_partner_company_name: null, company_agreement_signed: null,
};
let script: Uint8Array;
let css: Uint8Array;

test.beforeAll(async () => {
  const root = process.cwd();
  const require = createRequire(path.join(root, "package.json"));
  const viteRequire = createRequire(createRequire(require.resolve("vitest/package.json")).resolve("vite/package.json"));
  const esbuild = viteRequire("esbuild");
  const api = `
    const mutation = (path, method) => ({
      isPending: false,
      mutateAsync: async (body) => {
        const {userId, ...payload} = body;
        const response = await fetch(path + (userId ? "/" + userId : ""), {
          method, headers: {"Content-Type":"application/json"}, body: JSON.stringify(payload)
        });
        if (!response.ok) throw new Error("Fixture denied");
        return response.json();
      },
    });
    export const useInviteUser = () => mutation("/users", "POST");
    export const useUpdateUserRole = () => mutation("/users", "PATCH");
    export const useReferralCompanies = () => ({data: window.companies});
    export const useDealerProspectUserAccess = () => ({data:{items:[]}, isLoading: false, isError: false});
    export const useAuthedApi = () => () => Promise.reject(new Error("Unexpected request"));
    export const useDeleteUser = () => ({isPending: false});
    export const useResendTeamInvite = useDeleteUser;
    export const useRevokeTeamSessions = useDeleteUser;
    export const useSendTeamPasswordReset = useDeleteUser;
    export const useSetTeamAccountStatus = useDeleteUser;
    export const useUpdateDealerProspectUserAccess = useDeleteUser;
  `;
  const mocks: Record<string, string> = {
    "@/hooks/useApi": api,
    "next/link": "export default function Link({href, children, ...props}) {return <a href={href} {...props}>{children}</a>}",
  };
  const result = await esbuild.build({
    stdin: {
      resolveDir: root,
      loader: "tsx",
      contents: `
        import {useState} from "react";
        import {createRoot} from "react-dom/client";
        import {InviteMemberDialog} from "@/components/InviteMemberDialog";
        import {TeamMemberDrawer} from "@/components/settings/TeamMemberDrawer";
        import "@/app/globals.css";
        import "@/app/app-extras.css";
        function Fixture() {
          const [open, setOpen] = useState(true);
          const close = () => setOpen(false);
          return location.pathname === "/invite" ? <InviteMemberDialog open={open} onClose={close} /> :
            <TeamMemberDrawer user={open ? window.member : null} companies={window.companies} currentUserId="admin" onClose={close} />;
        }
        createRoot(document.getElementById("root")).render(<Fixture />);
      `,
    },
    bundle: true, platform: "browser", format: "iife", jsx: "automatic",
    write: false, outfile: "fixture.js",
    alias: { "@": path.join(root, "src") },
    loader: { ".module.css": "local-css", ".woff2": "dataurl", ".svg": "dataurl" },
    define: { "process.env": JSON.stringify({ NODE_ENV: "development" }) },
    plugins: [{ name: "no-live-auth", setup(build: any) {
      build.onResolve({ filter: /.*/ }, ({path: name}: {path: string}) => name in mocks ? { path: name, namespace: "fixture" } : undefined);
      build.onLoad({ filter: /.*/, namespace: "fixture" }, ({path: name}: {path: string}) => ({ contents: mocks[name], resolveDir: root, loader: "tsx" }));
    } }],
  });
  script = result.outputFiles.find((file: { path: string }) => file.path.endsWith(".js")).contents;
  css = result.outputFiles.find((file: { path: string }) => file.path.endsWith(".css")).contents;
});

async function fixture(page: Page, mode: "/invite" | "/member", overrides = {}) {
  const changes: Array<{ method: string; path: string; body: Record<string, unknown> }> = [];
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === "/fixture.js") return route.fulfill({ body: Buffer.from(script), contentType: "application/javascript" });
    if (url.pathname === "/fixture.css") return route.fulfill({ body: Buffer.from(css), contentType: "text/css" });
    if (url.pathname === "/favicon.ico") return route.fulfill({ status: 204 });
    if (url.pathname.startsWith("/users")) {
      changes.push({ method: route.request().method(), path: url.pathname, body: route.request().postDataJSON() });
      return route.fulfill({ json: { id: memberId } });
    }
    return route.fulfill({ contentType: "text/html", body: `<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script>window.companies=${JSON.stringify(companies)};window.member=${JSON.stringify({ ...member, ...overrides })};</script><script src="/fixture.js"></script>` });
  });
  await page.goto(origin + mode);
  return changes;
}

async function identifyInvitee(page: Page) {
  await page.getByLabel("Email", { exact: true }).fill("invitee@example.test");
  await page.getByLabel("Name", { exact: true }).fill("Morgan Example");
}

test("CPA owner invite requires approval and uses the exact legal firm subtype", async ({ page }) => {
  const changes = await fixture(page, "/invite");
  await identifyInvitee(page);
  await page.getByRole("radio", { name: /^CPA \/ tax preparer/ }).click();
  await page.getByLabel("Firm relationship").selectOption("owner");
  await page.getByLabel("Legal firm name").fill("Morgan Tax LLC");
  const subtype = page.getByLabel("Firm type", { exact: true });
  await subtype.selectOption("enrolled_agent");
  await expect(subtype.getByRole("option", { name: "Mortgage brokerage" })).toHaveCount(0);
  const send = page.getByRole("button", { name: "Send invite" });
  await expect(send).toBeDisabled();
  await page.getByRole("checkbox", { name: /I approve this firm/ }).check();
  await send.click();
  await expect.poll(() => changes.length).toBe(1);
  expect(changes[0]).toEqual({
    method: "POST", path: "/users",
    body: {
      email: "invitee@example.test", name: "Morgan Example", role: "dealer_partner",
      company_name: "Morgan Tax LLC", account_types: [],
      partner_onboarding: { portal_type: "accountant", seat: "owner", firm_type: "enrolled_agent", approve_owner: true },
    },
  });
});

test("changing the firm category clears the selected firm and sends a staff invite only", async ({ page }) => {
  const changes = await fixture(page, "/invite");
  await identifyInvitee(page);
  await page.getByRole("radio", { name: /^CPA \/ tax preparer/ }).click();
  const existing = page.getByLabel("Existing firm", { exact: true });
  await existing.selectOption(cpaId);
  await page.getByRole("radio", { name: /^Broker agency/ }).click();
  await expect(existing).toHaveValue("");
  await expect(existing.getByRole("option", { name: /North Tax Advisors|General Partner/ })).toHaveCount(0);
  const send = page.getByRole("button", { name: "Send invite" });
  await expect(send).toBeDisabled();
  await existing.selectOption(brokerId);
  await send.click();
  await expect.poll(() => changes.length).toBe(1);
  expect(changes[0]).toEqual({
    method: "POST", path: "/users",
    body: {
      email: "invitee@example.test", name: "Morgan Example", role: "professional_referral_partner",
      referral_partner_company_id: brokerId, account_types: [],
      partner_onboarding: { portal_type: "broker", seat: "staff" },
    },
  });
});

test("broker-owner onboarding uses the existing professional referral login and brokerage subtype", async ({ page }) => {
  const changes = await fixture(page, "/invite");
  await identifyInvitee(page);
  await page.getByRole("radio", { name: /^Broker agency/ }).click();
  await page.getByLabel("Firm relationship").selectOption("owner");
  await page.getByLabel("Legal firm name").fill("Morgan Lending LLC");
  await page.getByLabel("Firm type", { exact: true }).selectOption("mortgage_brokerage");
  await page.getByRole("checkbox", { name: /I approve this firm/ }).check();
  await page.getByRole("button", { name: "Send invite" }).click();
  await expect.poll(() => changes.length).toBe(1);
  expect(changes[0].body).toMatchObject({
    role: "professional_referral_partner", company_name: "Morgan Lending LLC",
    partner_onboarding: { portal_type: "broker", seat: "owner", firm_type: "mortgage_brokerage", approve_owner: true },
  });
});

test("owner enrollment can reuse an exact eligible company without replacing its legal name", async ({ page }) => {
  const changes = await fixture(page, "/invite");
  await identifyInvitee(page);
  await page.getByRole("radio", { name: /^CPA \/ tax preparer/ }).click();
  await page.getByLabel("Firm relationship").selectOption("owner");
  const firm = page.getByLabel("Firm profile", { exact: true });
  await expect(firm.getByRole("option", { name: "General Partner" })).toHaveCount(0);
  await firm.selectOption(eligibleOwnerFirmId);
  const legalName = page.getByLabel("Legal firm name");
  await expect(legalName).toHaveValue("Registered Referral Firm LLC");
  await expect(legalName).not.toBeEditable();
  await page.getByLabel("Firm type", { exact: true }).selectOption("cpa_firm");
  await page.getByRole("checkbox", { name: /I approve this firm/ }).check();
  await page.getByRole("button", { name: "Send invite" }).click();
  await expect.poll(() => changes.length).toBe(1);
  expect(changes[0].body).toMatchObject({
    referral_partner_company_id: eligibleOwnerFirmId,
    company_name: "Registered Referral Firm LLC",
    partner_onboarding: { portal_type: "accountant", seat: "owner", firm_type: "cpa_firm", approve_owner: true },
  });
});

test("existing referral staff attachment requires a confirmed exact firm and leaves the role alone", async ({ page }) => {
  const changes = await fixture(page, "/member");
  await page.getByLabel("Firm workspace", { exact: true }).selectOption("accountant");
  const existing = page.getByLabel("Existing firm", { exact: true });
  await expect(existing.getByRole("option", { name: "River Brokerage" })).toHaveCount(0);
  await existing.selectOption(cpaId);
  const attach = page.getByRole("button", { name: "Attach staff" });
  await expect(attach).toBeDisabled();
  await page.getByRole("checkbox", { name: /I confirm avery@example.test/ }).check();
  await attach.click();
  await expect.poll(() => changes.length).toBe(1);
  expect(changes[0]).toEqual({
    method: "PATCH", path: "/users/" + memberId,
    body: {
      referral_partner_company_id: cpaId,
      partner_onboarding: { portal_type: "accountant", seat: "staff", confirm_match: true, expected_email: "avery@example.test" },
    },
  });
  await expect(page.getByText("Member linked to the firm. Their role is unchanged.")).toBeVisible();
  await expect(page.getByText("CPA / tax preparer · North Tax Advisors")).toBeVisible();
});

test("an already classified member shows their firm and can edit contact details without re-enrollment", async ({ page }) => {
  const changes = await fixture(page, "/member", {
    role: "professional_referral_partner", partner_portal_type: "accountant", partner_seat: "staff",
    referral_partner_company_id: cpaId, referral_partner_company_name: "North Tax Advisors",
  });
  await expect(page.getByText("CPA / tax preparer · North Tax Advisors")).toBeVisible();
  await expect(page.getByText("Firm staff", { exact: true })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Access profile" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Attach staff" })).toHaveCount(0);
  await page.getByLabel("Name", { exact: true }).fill("Avery Updated");
  await page.getByRole("button", { name: "Save access" }).click();
  await expect.poll(() => changes.length).toBe(1);
  expect(changes[0].body).toMatchObject({ role: "professional_referral_partner", referral_partner_company_id: cpaId, name: "Avery Updated" });
  expect(changes[0].body).not.toHaveProperty("partner_onboarding");
});
