import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, type NextFetchEvent } from "next/server";
import middleware from "@/middleware";

const session = vi.hoisted(() => ({ userId: null as string | null }));
vi.mock("@/lib/appUrl", () => ({ APP_ORIGIN: "https://app.example.test" }));
vi.mock("@clerk/nextjs/server", () => ({
  createRouteMatcher: (paths: string[]) => (request: NextRequest) =>
    paths.some(path => new RegExp("^" + path + "$").test(request.nextUrl.pathname)),
  clerkMiddleware: (handle: (auth: unknown, req: NextRequest) => Promise<Response>) =>
    (req: NextRequest) => handle(async () => ({
      userId: session.userId,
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
  });
  afterEach(() => { vi.unstubAllEnvs(); });

  it.each([
    "/client/apply", "/pipeline", "/client/dealer-intakes", "/?workspace=loans",
    "/pipeline?file=171cf821-67ff-4d15-a922-ca43bd41777e&tab=documents",
    "/client/dealer-intakes?intake=171cf821-67ff-4d15-a922-ca43bd41777e",
  ])("preserves the selected public path %s on both legs", async path => {
    const destination = "https://app.example.test" + path;
    const signIn = new URL((await locationFor(path + (path.includes("?") ? "&" : "?") + "pin=discard"))!);
    expect(signIn.searchParams.get("redirect_url")).toBe(destination);
    session.userId = "client";
    expect(await locationFor(signIn.pathname + signIn.search)).toBe(destination);
  });

  it("rejects a return URL pointing to the worker itself", async () => {
    session.userId = "client";
    expect(await locationFor("/sign-in?redirect_url=https%3A%2F%2Flocalhost%3A3000%2Fpipeline"))
      .toBe("https://app.example.test/");
  });
});
