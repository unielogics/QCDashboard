"use client";

import { SignUp, useAuth } from "@clerk/nextjs";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { AuthMarketingShell } from "@/components/auth/AuthMarketingShell";
import { CLERK_APPEARANCE } from "@/components/auth/clerkAppearance";
import {
  COMPANY_NAME,
  DISCLOSURE_VERSION,
  PRIVACY_VERSION,
  TERMS_VERSION,
} from "@/lib/legal";
import { PENDING_SIGNUP_ATTRIBUTION_KEY } from "@/hooks/useRecordPendingSignupAttribution";
import { readCapitalReadinessHandoffFragment, storePendingCapitalReadinessHandoff } from "@/lib/capitalReadinessHandoff";

// localStorage key used to bridge "user accepted at signup time" → the
// post-signup auto-record effect (in app/providers.tsx via
// useRecordPendingConsent).
const PENDING_CONSENT_KEY = "qc.pendingLegalConsent";

export default function SignUpPage() {
  const { isLoaded, isSignedIn } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [accepted, setAccepted] = useState(false);
  const [emailMarketing, setEmailMarketing] = useState(false);
  const [updatesEmail, setUpdatesEmail] = useState("");
  const [confirmedEmail, setConfirmedEmail] = useState("");
  const partnerInvitation = searchParams.get("role") === "partner" && Boolean(searchParams.get("__clerk_ticket"));
  const includeMarketing = !partnerInvitation && emailMarketing;

  useEffect(() => {
    const handoff = readCapitalReadinessHandoffFragment();
    if (handoff) {
      // Main Street currently enters through account creation. Retain the
      // consented diagnostic only for this browser tab until the authenticated
      // application workflow claims it; never move these financial answers to
      // query parameters or shared localStorage.
      storePendingCapitalReadinessHandoff(handoff);
    }
  }, []);

  useEffect(() => {
    if (isLoaded && isSignedIn) {
      router.replace("/");
    }
  }, [isLoaded, isSignedIn, router]);

  useEffect(() => {
    if (!isLoaded || isSignedIn) return;
    if (searchParams.get("role") === "partner") {
      window.localStorage.removeItem(PENDING_SIGNUP_ATTRIBUTION_KEY);
      return;
    }
    let referrer: URL | null = null;
    try { referrer = document.referrer ? new URL(document.referrer) : null; } catch { referrer = null; }
    const page = searchParams.get("page")
      ?? (referrer?.hostname.endsWith("qualifiedcommercial.com") ? `${referrer.pathname}${referrer.search}` : undefined);
    window.localStorage.setItem(PENDING_SIGNUP_ATTRIBUTION_KEY, JSON.stringify({
      source: searchParams.get("source") ?? "public_site",
      page,
      program: searchParams.get("program") ?? referrer?.searchParams.get("program") ?? undefined,
      funding_intent: searchParams.get("funding_intent") ?? referrer?.searchParams.get("funding_intent") ?? undefined,
      vertical: searchParams.get("vertical") ?? referrer?.searchParams.get("vertical") ?? undefined,
      campaign: searchParams.get("campaign") ?? referrer?.searchParams.get("utm_campaign") ?? undefined,
      cta: searchParams.get("cta") ?? undefined,
    }));
  }, [isLoaded, isSignedIn, searchParams]);

  // When the user checks the box, capture acceptance to localStorage
  // with a UTC timestamp + the document versions. The post-signup hook
  // reads this and POSTs to /api/v1/legal/accept once auth completes.
  const onAccept = (checked: boolean) => {
    setAccepted(checked);
    if (checked) {
      localStorage.setItem(
        PENDING_CONSENT_KEY,
        JSON.stringify({
          terms_version: TERMS_VERSION,
          privacy_version: PRIVACY_VERSION,
          disclosure_version: DISCLOSURE_VERSION,
          accepted_at: new Date().toISOString(),
        }),
      );
    } else {
      localStorage.removeItem(PENDING_CONSENT_KEY);
    }
  };

  if (!isLoaded || isSignedIn) {
    return <div className="qc-marketing" style={{ minHeight: "100vh" }} aria-hidden="true" />;
  }

  return (
    <AuthMarketingShell>
      {/* Consent gate — must be checked before the Clerk form renders.
          Hidden rather than disabled so the user can't bypass via
          devtools (Clerk handles its own submit). */}
      <div
        style={{
          width: "100%",
          padding: 18,
          borderRadius: 12,
          background: "rgba(8, 14, 33, 0.85)",
          border: `1px solid ${accepted ? "#34D399" : "rgba(255,255,255,0.10)"}`,
          backdropFilter: "blur(12px)",
          boxShadow: "0 24px 60px rgba(0, 0, 0, 0.55)",
          marginBottom: 16,
          transition: "border-color 120ms",
        }}
      >
        <label style={{ display: "flex", alignItems: "flex-start", gap: 10, cursor: "pointer" }}>
          <input
            type="checkbox"
            checked={accepted}
            onChange={(e) => onAccept(e.target.checked)}
            aria-required
            style={{
              marginTop: 2,
              accentColor: "var(--ms-accent)",
              width: 18,
              height: 18,
              cursor: "pointer",
            }}
          />
          <span style={{ fontSize: 13, color: "#E2E8F0", lineHeight: 1.55 }}>
            I agree to {COMPANY_NAME}&apos;s{" "}
            <Link
              href="/terms"
              target="_blank"
              style={{ color: "var(--ms-accent-700)", fontWeight: 700, textDecoration: "underline" }}
            >
              Terms &amp; Conditions
            </Link>
            ,{" "}
            <Link
              href="/privacy"
              target="_blank"
              style={{ color: "var(--ms-accent-700)", fontWeight: 700, textDecoration: "underline" }}
            >
              Privacy Policy
            </Link>
            , and{" "}
            <Link
              href="/disclosures"
              target="_blank"
              style={{ color: "var(--ms-accent-700)", fontWeight: 700, textDecoration: "underline" }}
            >
              Funding / AI / Communications Disclosure
            </Link>
            {partnerInvitation ? "." : ", and agree to receive emails about my loan file."}
          </span>
        </label>
        {!partnerInvitation && (
          <p style={{ margin: "10px 0 0 28px", color: "#CBD5E1", fontSize: 13, lineHeight: 1.55 }}>
            Text messages are optional. When you enter a mobile number on your application, you can choose
            Customer Care texts and marketing texts separately. Creating an account does not sign you up for either.
          </p>
        )}
        {!partnerInvitation && <label style={{ display: "flex", gap: 10, alignItems: "flex-start", marginTop: 12, color: "#E2E8F0", fontSize: 13 }}>
          <input type="checkbox" checked={emailMarketing} onChange={(e) => {
            setEmailMarketing(e.target.checked);
            setConfirmedEmail("");
          }} />
          Email me financing education and lending updates from Qualified Commercial. I can unsubscribe at any time.
        </label>}
        {includeMarketing && (
          <form onSubmit={(e) => { e.preventDefault(); setConfirmedEmail(updatesEmail.trim().toLowerCase()); }}
            style={{ display: "grid", gap: 6, marginTop: 8, color: "#E2E8F0", fontSize: 13 }}>
            <label htmlFor="signup-updates-email">Email address for updates and account creation</label>
            <input id="signup-updates-email" type="email" autoComplete="email" required value={updatesEmail} onChange={(e) => {
              setUpdatesEmail(e.target.value);
              setConfirmedEmail("");
            }} />
            {!confirmedEmail && <button type="submit">Use this address</button>}
          </form>
        )}
        <div
          style={{
            marginTop: 10,
            fontSize: 11,
            color: accepted ? "#34D399" : "var(--ms-muted)",
            fontWeight: 600,
            display: "flex",
            alignItems: "center",
            gap: 6,
          }}
        >
          {accepted
            ? "✓ Documents accepted — you can create your account below."
            : "Check the box to enable account creation."}
        </div>
      </div>

      {accepted && (!includeMarketing || confirmedEmail) ? (
        <SignUp
          appearance={CLERK_APPEARANCE}
          routing="path"
          path="/sign-up"
          initialValues={includeMarketing ? { emailAddress: confirmedEmail } : undefined}
          unsafeMetadata={includeMarketing ? {
            qc_lending_updates_v1: true,
            qc_lending_updates_email_v1: confirmedEmail,
          } : {}}
        />
      ) : (
        <div
          style={{
            width: "100%",
            padding: 32,
            borderRadius: 12,
            background: "rgba(255, 255, 255, 0.03)",
            border: "1px dashed rgba(255, 255, 255, 0.12)",
            color: "var(--ms-muted)",
            fontSize: 13,
            textAlign: "center",
          }}
        >
          {accepted ? "Confirm your email above or turn off optional updates to continue." : "The account creation form will appear once you accept the documents above."}
        </div>
      )}
    </AuthMarketingShell>
  );
}
