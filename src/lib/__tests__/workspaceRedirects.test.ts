import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, type NextFetchEvent } from "next/server";
import middleware from "@/middleware";

const session = vi.hoisted(() => ({ userId: null as string | null, role: null as string | null }));
vi.mock("@/lib/appUrl", () => ({ APP_ORIGIN: "https://app.example.test" }));
vi.mock("@clerk/nextjs/server", () => ({
  createRouteMatcher: (paths: string[]) => (request: NextRequest) =>
    paths.some(path => new RegExp("^" + path + "$").test(request.nextUrl.pathname)),
  clerkMiddleware: (handle: (auth: unknown, req: NextRequest) => Promise<Response>) =>
    (req: NextRequest) => handle(async () => ({
      userId: session.userId,
      sessionClaims: { publicMetadata: { role: session.role } },
      redirectToSignIn: (options?: { returnBackUrl: string }) => {
        const signIn = new URL("https://app.example.test/sign-in");
        if (options) signIn.searchParams.set("redirect_url", options.returnBackUrl);
        return Response.redirect(signIn);
      },
    }), req),
}));

async function locationFor(path: string) {
  const request = new NextRequest("https://localhost:3000" + path, {
    headers: { host: "app.example.test", cookie: "qc_visual_qa_user=seed" },
  });
  const response = await middleware(request, {} as NextFetchEvent);
  return (response as Response).headers.get("location");
}

describe("workspace sign-in through the production SSR proxy", () => {
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_QC_VISUAL_QA", "");
    session.userId = null;
    session.role = null;
  });
  afterEach(() => { vi.unstubAllEnvs(); });

  it.each([
    "/client/apply", "/pipeline", "/client/dealer-intakes", "/?workspace=loans",
    "/pipeline?file=171cf821-67ff-4d15-a922-ca43bd41777e&tab=documents",
    "/pipeline?review=171cf821-67ff-4d15-a922-ca43bd41777e",
    "/pipeline?playbook=171cf821-67ff-4d15-a922-ca43bd41777e",
    "/pipeline?attention=pending", "/pipeline?working_capital=pending", "/pipeline?working_capital=reviews",
    "/client/dealer-intakes?intake=171cf821-67ff-4d15-a922-ca43bd41777e",
  ])("preserves the selected public path %s on both legs", async path => {
    const destination = "https://app.example.test" + path;
    const signIn = new URL((await locationFor(path + (path.includes("?") ? "&" : "?") + "pin=discard"))!);
    expect(signIn.searchParams.get("redirect_url")).toBe(destination);
    session.userId = "client";
    expect(await locationFor(signIn.pathname + signIn.search)).toBe(destination);
  });

  it.each([
    "/files/171cf821-67ff-4d15-a922-ca43bd41777e",
    "/clients/171cf821-67ff-4d15-a922-ca43bd41777e",
    "/admin/ai-underwriter-leads",
    "/profile/notifications",
  ])("returns a signed-out QC operator to %s without email parameters", async path => {
    const destination = "https://app.example.test" + path;
    const signIn = new URL((await locationFor(path + "?token=discard&tab=discard"))!);
    expect(signIn.pathname).toBe("/sign-in");
    expect(signIn.searchParams.get("redirect_url")).toBe(destination);
    session.userId = "operator";
    session.role = "super_admin";
    expect(await locationFor(signIn.pathname + signIn.search)).toBe(destination);
  });

  it.each(["client", "loan_exec"])("denies %s a direct link to lead preferences", async role => {
    session.userId = "signed-in";
    session.role = role;
    expect(await locationFor("/profile/notifications")).toBe("https://app.example.test/");
  });

  it("retains only the canonical response task through both sign-in redirects", async () => {
    const path = "/messages?view=response&intake_id=171cf821-67ff-4d15-a922-ca43bd41777e";
    const destination = "https://app.example.test" + path;
    const signIn = new URL((await locationFor(path + "&token=discard&redirect_url=https://outside.example"))!);
    expect(signIn.searchParams.get("redirect_url")).toBe(destination);
    session.userId = "operator";
    session.role = "loan_exec";
    expect(await locationFor(signIn.pathname + signIn.search)).toBe(destination);
    signIn.searchParams.set("redirect_url", destination + "&intake_id=bad");
    expect(await locationFor(signIn.pathname + signIn.search)).toBe("https://app.example.test/");
  });

  it("keeps the admin activity destination across sign-in without forwarding email parameters", async () => {
    const target = "https://app.example.test/?workspace=connection-activity";
    const signIn = new URL((await locationFor("/?workspace=connection-activity&item_id=discard&token=discard"))!);
    expect(signIn.searchParams.get("redirect_url")).toBe(target);
    session.userId = "super-admin";
    expect(await locationFor(signIn.pathname + signIn.search)).toBe(target);
    signIn.searchParams.set("redirect_url", target + "&pin=discard#another-section");
    expect(await locationFor(signIn.pathname + signIn.search)).toBe(target);
    signIn.searchParams.set("redirect_url", "https://outside.example.test/?workspace=connection-activity");
    expect(await locationFor(signIn.pathname + signIn.search)).toBe("https://app.example.test/");
  });

  it("rejects a return URL pointing to the worker itself", async () => {
    session.userId = "client";
    expect(await locationFor("/sign-in?redirect_url=https%3A%2F%2Flocalhost%3A3000%2Fpipeline"))
      .toBe("https://app.example.test/");
  });
});
