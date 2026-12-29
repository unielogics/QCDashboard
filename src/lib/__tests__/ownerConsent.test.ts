import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "@/app/oauth/consent/route";

const session = vi.hoisted(() => vi.fn());
vi.mock("@clerk/nextjs/server", () => ({ auth: session }));
const host = "app.qualifiedcommercial.com";
const api = "https://api.qualifiedcommercial.com";
const user = { clerk_id: "user_fictional", role: "super_admin", account_status: "active", can_access_funding: true };
const args = {
  client_id: "https://claude.ai/oauth/mcp-oauth-client-metadata",
  redirect_uri: "https://claude.ai/api/mcp/auth_callback",
  resource: api + "/api/v1/owner/briefing/mcp",
  scope: "qc:leads:read offline_access",
  response_type: "code",
  code_challenge_method: "S256",
  code_challenge: "a".repeat(43),
  state: "fictional-opaque-state",
};
const request = (overrides: Record<string, string> = {}, suffix = "", domain = host) =>
  new NextRequest("https://" + host + "/oauth/consent?" + new URLSearchParams({ ...args, ...overrides }) + suffix,
    { headers: { host: domain } });
const profile = vi.fn();
const token = vi.fn();
beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_API_URL", api);
  vi.stubEnv("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", "pk_live_" + Buffer.from("clerk.qualifiedcommercial.com$").toString("base64url"));
  token.mockResolvedValue("fictional-session");
  session.mockResolvedValue({ userId: user.clerk_id, getToken: token });
  profile.mockImplementation(async () => Response.json(user));
  vi.stubGlobal("fetch", profile);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

describe("QC briefing OAuth consent", () => {
  it("mounts Clerk alone without exposing a session, account or request in the HTML", async () => {
    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(profile).toHaveBeenCalledWith(api + "/api/v1/auth/me", expect.objectContaining({
      redirect: "error", cache: "no-store", headers: { Authorization: "Bearer fictional-session" },
    }));
    expect(profile).toHaveBeenCalledTimes(1);
    const html = await response.text();
    expect(html).toContain("mountOAuthConsent");
    expect(html).not.toMatch(/fictional|consented|<form|window\.location|localStorage|analytics/i);
    const csp = response.headers.get("content-security-policy")!;
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("base-uri 'none'");
    expect(csp).toContain("nonce-" + html.match(/nonce="([^"]+)"/)![1]);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    const second = await GET(request({ scope: "qc:leads:read" }));
    expect(second.status).toBe(200);
    expect(second.headers.get("content-security-policy")).not.toBe(csp);
  });
  it.each([
    ["client_id", "other"], ["resource", api], ["scope", "profile qc:leads:read"],
    ["redirect_uri", args.redirect_uri + "?next=here"], ["scope", "offline_access"],
    ["scope", "qc:leads:read qc:leads:read"], ["response_type", "token"], ["state", ""],
    ["code_challenge_method", "plain"], ["code_challenge", "X"], ["organization_id", "other"],
    ["consented", "true"], ["client_secret", "never"], ["request_uri", "https://example.org"],
    ["state", "invalid\nvalue"],
  ])("rejects incorrect %s before consulting the account", async (key, value) => {
    const response = await GET(request({ [key]: value }));
    expect(response.status).toBe(400);
    expect(session).not.toHaveBeenCalled();
    expect(profile).not.toHaveBeenCalled();
  });
  it("rejects repeated query parameters, missing request and secondary host", async () => {
    expect((await GET(request({}, "&scope=qc:leads:read"))).status).toBe(400);
    expect((await GET(request({}, "", "example.org"))).status).toBe(400);
    expect((await GET(new NextRequest("https://" + host + "/oauth/consent", { headers: { host } }))).status).toBe(400);
    expect(profile).not.toHaveBeenCalled();
  });
  it("requires sign-in and the configured production issuer and API", async () => {
    session.mockResolvedValueOnce({ userId: null });
    expect((await GET(request())).status).toBe(401);
    token.mockResolvedValueOnce(null);
    expect((await GET(request())).status).toBe(401);
    vi.stubEnv("NEXT_PUBLIC_API_URL", "https://example.org");
    expect((await GET(request())).status).toBe(503);
    vi.stubEnv("NEXT_PUBLIC_API_URL", api);
    vi.stubEnv("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", "pk_live_wrong");
    expect((await GET(request())).status).toBe(503);
    expect(profile).not.toHaveBeenCalled();
  });
  it.each([{ role: "loan_exec" }, { role: "client" }, { account_status: "inactive" },
    { clerk_id: "someone_else" }, { can_access_funding: false }])("refuses a different or unauthorized account", async change => {
    profile.mockResolvedValueOnce(Response.json({ ...user, ...change }));
    const response = await GET(request());
    expect(response.status).toBe(403);
    expect(await response.text()).not.toMatch(/script|fictional/);
  });
  it("keeps provider failures private", async () => {
    profile.mockRejectedValueOnce(new Error("fictional-upstream-detail"));
    const response = await GET(request());
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("fictional");
  });
});
