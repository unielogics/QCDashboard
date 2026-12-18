"use client";

import { SignIn, useAuth } from "@clerk/nextjs";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { clientSignInTarget } from "@/lib/clientWorkspaces";
import { APP_ORIGIN } from "@/lib/appUrl";
import { useEffect } from "react";
import { AuthMarketingShell } from "@/components/auth/AuthMarketingShell";
import { CLERK_APPEARANCE } from "@/components/auth/clerkAppearance";

export default function SignInPage() {
  const { isLoaded, isSignedIn } = useAuth();
  const router = useRouter();
  const search = useSearchParams();
  const target = clientSignInTarget(search?.get("redirect_url") ?? null,
    typeof window !== "undefined" ? window.location.origin : APP_ORIGIN);

  // Belt-and-suspenders alongside middleware: if we land here while
  // already signed in (user typed /sign-in or hit a stale URL),
  // bounce to the dashboard. Clerk's <SignIn> renders nothing for
  // signed-in users; its built-in auto-redirect doesn't always fire
  // on Amplify SSR.
  useEffect(() => {
    if (isLoaded && isSignedIn) {
      router.replace(target ?? "/");
    }
  }, [isLoaded, isSignedIn, router, target]);

  if (!isLoaded || isSignedIn) {
    return <div className="qc-marketing" style={{ minHeight: "100vh" }} aria-hidden="true" />;
  }

  return (
    <AuthMarketingShell>
      <SignIn appearance={CLERK_APPEARANCE} routing="path" path="/sign-in" forceRedirectUrl={target ?? undefined} />
      <div style={{ textAlign: "center", marginTop: 14 }}>
        <Link
          href="/forgot-password"
          style={{ color: "var(--ms-muted)", fontSize: 13, textDecoration: "none", fontWeight: 600 }}
        >
          Forgot your password?
        </Link>
      </div>
    </AuthMarketingShell>
  );
}
