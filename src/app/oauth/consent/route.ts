import { auth } from "@clerk/nextjs/server";
import { randomBytes } from "node:crypto";
import type { NextRequest } from "next/server";

export const dynamic = "force-dynamic";

const issuer = "https://clerk.qualifiedcommercial.com";
const api = "https://api.qualifiedcommercial.com";
const client = "https://claude.ai/oauth/mcp-oauth-client-metadata";
const callback = "https://claude.ai/api/mcp/auth_callback";
const scope = "qc:leads:read";
const resource = api + "/api/v1/owner/briefing/mcp";

const headers = {
  "Cache-Control": "private, no-store, max-age=0",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
};

function unavailable(status: number) {
  return new Response("This connection is unavailable. Sign in to QC, then restart the connection from Claude.", {
    status, headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" },
  });
}

// Clerk owns the authorization flow. Restrict this surface to the single QC
// client and never pass request fields into markup or a redirect.
function isBriefingRequest(params: URLSearchParams) {
  const seen = new Set<string>();
  for (const [key, value] of params) {
    if (seen.has(key) || !/^[a-z_][a-z0-9_]*$/.test(key) ||
        /[\u0000-\u001f\u007f]/.test(value) ||
        ["consented", "organization_id", "access_token", "id_token", "refresh_token", "code",
          "client_secret", "code_verifier", "request", "request_uri"].includes(key)) return false;
    seen.add(key);
  }
  const scopes = (params.get("scope") ?? "").split(" ");
  return params.get("client_id") === client && params.get("redirect_uri") === callback &&
    params.get("resource") === resource && params.get("response_type") === "code" &&
    params.get("code_challenge_method") === "S256" &&
    /^[a-zA-Z0-9_-]{43}$/.test(params.get("code_challenge") ?? "") &&
    Boolean(params.get("state")) && scopes.includes(scope) &&
    scopes.every(item => item === scope || item === "offline_access") &&
    scopes.length === new Set(scopes).size;
}

export async function GET(req: NextRequest) {
  if (req.headers.get("host") !== "app.qualifiedcommercial.com" ||
      !isBriefingRequest(req.nextUrl.searchParams)) return unavailable(400);

  try {
    const session = await auth();
    if (!session.userId) return unavailable(401);
    const key = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ?? "";
    if (!/^pk_live_[A-Za-z0-9_-]+={0,2}$/.test(key) ||
        Buffer.from(key.slice(8), "base64url").toString() !== new URL(issuer).host + "$" ||
        process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, "") !== api) return unavailable(503);

    // Never expose a session token to the browser response. The reporting
    // API independently rechecks the unique primary account and duty roster.
    const token = await session.getToken();
    if (!token) return unavailable(401);
    const profile = await fetch(api + "/api/v1/auth/me", {
      headers: { Authorization: "Bearer " + token }, cache: "no-store", redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if (!profile.ok) return unavailable(403);
    const user = await profile.json();
    if (user.clerk_id !== session.userId || user.role !== "super_admin" ||
        user.account_status !== "active" || user.can_access_funding !== true) return unavailable(403);

    // Standalone response keeps OAuth parameters outside the shared app
    // shell. Clerk's prebuilt UI renders the exact grant and handles denial.
    const nonce = randomBytes(18).toString("base64");
    const policy = [
      "default-src 'none'", "base-uri 'none'", "frame-ancestors 'none'",
      "script-src 'nonce-" + nonce + "' " + issuer,
      "connect-src " + issuer, "style-src 'unsafe-inline'",
      "img-src data: " + issuer + " https://img.clerk.com https://images.clerk.dev",
      "font-src data: " + issuer, "form-action " + issuer + " https://claude.ai",
    ].join("; ");
    const page = `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Connect Claude · Qualified Commercial</title>
<style>
body{margin:0;background:#f5f7fa;color:#172e43;font:16px/1.55 system-ui,sans-serif}
main{max-width:32rem;margin:5vh auto;padding:1rem}
h1{font-size:1.5rem;line-height:1.25;margin:.5rem 0}
small{font-size:.8rem;letter-spacing:.06em;font-weight:700}
#consent{display:flex;justify-content:center;margin-top:1rem}
</style>
</head><body><main>
<small>QUALIFIED COMMERCIAL</small>
<h1>Connect Claude to your lead report</h1>
<p>Review the requested permissions below. QC shares aggregate results only. This connection cannot open a client file or send messages.</p>
<p id="status" role="status">Loading your permission request…</p>
<div id="consent"></div>
<noscript>Turn on JavaScript and restart the connection from Claude.</noscript>
</main>
<script defer crossorigin="anonymous" src="${issuer}/npm/@clerk/ui@1/dist/ui.browser.js"></script>
<script defer crossorigin="anonymous" data-clerk-publishable-key="${key}" src="${issuer}/npm/@clerk/clerk-js@6/dist/clerk.browser.js"></script>
<script nonce="${nonce}">
window.addEventListener('DOMContentLoaded', async () => {
  const status = document.getElementById('status');
  try {
    const clerk = window.Clerk;
    if (!clerk || !window.__internal_ClerkUICtor) throw new Error();
    await clerk.load({ui: {ClerkUI: window.__internal_ClerkUICtor}});
    if (!clerk.user || !clerk.session) throw new Error();
    clerk.mountOAuthConsent(document.getElementById('consent'));
    status.hidden = true;
  } catch {
    status.textContent = 'Unable to load permissions. Sign in to QC and restart the connection from Claude.';
  }
});
</script></body></html>`;
    return new Response(page, {
      headers: { ...headers, "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": policy },
    });
  } catch {
    return unavailable(503);
  }
}
