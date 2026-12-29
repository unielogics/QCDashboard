"use client";

import { useEffect, useState, type ReactNode } from "react";
import MfaBanner from "@/components/MfaBanner";
import { usePathname, useRouter } from "next/navigation";
import { Sidebar } from "./Sidebar";
import { MobileBottomNav } from "./MobileBottomNav";
import TopBar from "./TopBar";
import { LeadResponseAlert, LeadResponseProvider } from "@/components/communications/LeadResponseAccess";
import AIRail from "./AIRail";
import GlobalSearch from "./GlobalSearch";
import { useUI, readPersistedSidebar, readPersistedTheme } from "@/store/ui";
import { isBareRoute as computeBareRoute } from "@/lib/shellRoutes";
import { useCurrentUser, useContractStatus } from "@/hooks/useApi";
import { usePartnerFirmWorkspace } from "@/hooks/usePartnerRead";
import { useRecordPendingConsent } from "@/hooks/useRecordPendingConsent";
import { useRecordPendingSignupAttribution } from "@/hooks/useRecordPendingSignupAttribution";
import { useLiveInvalidation } from "@/lib/liveInvalidation";
import { SIGN_IN_URL, CAPITAL_APP_ORIGIN } from "@/lib/appUrl";
import { _setActiveProfileFromUser } from "@/store/role";
import { isPrimaryShortcut } from "@/lib/platformShortcuts";
import { isReferralPartner } from "@/lib/roleAccess";
import { Role, ContractType } from "@/lib/enums.generated";
import { PlatformAccessGate } from "@/components/broker/PlatformAccessGate";
import { PhoneRequiredGate, phoneGateSkipped } from "@/components/shell/PhoneRequiredGate";
import { AcknowledgmentGate } from "@/components/shell/AcknowledgmentGate";
import { ConsoleAccessNotice } from "@/components/shell/ConsoleAccessNotice";
import { CapitalReadinessClaimGate } from "@/components/application/CapitalReadinessClaimGate";
import { clientWorkspaces } from "@/lib/clientWorkspaces";
import { ClientWorkspaceEntry } from "./ClientWorkspaceEntry";
import { OPERATOR_CONSOLE_ROLES } from "@/lib/consoles";
import { useConsoleAuth } from "@/lib/consoleAuth";
import { ADMIN_PARTNER_WORKSPACE_PATH, LEGACY_PARTNER_PREVIEW_PATH } from "@/lib/adminPartnerWorkspace";
import { PARTNER_FILES_PATH, PARTNER_NEW_FILE_PATH } from "@/lib/partnerPortalRoutes";
import { OWNER_REFERRAL_AGREEMENT_PATH, PARTNER_ONBOARDING_PATH, requiresFirmAgreementGate } from "@/lib/referralAgreement";

export default function AppShell({
  children,
  isAgreementPortal = false,
}: {
  children: ReactNode;
  // Server-detected: true when this request's Host header is
  // agreement.qualifiedcommercial.com (see layout.tsx + lib/agreementPortal.ts).
  // After middleware's host-based rewrite, usePathname() below still reports
  // the ORIGINAL request path ("/", "/referral-protection"), never
  // "/agreement/...", so pathname alone can't detect the portal on that host.
  isAgreementPortal?: boolean;
}) {
  const pathname = usePathname();
  const isBareRoute = computeBareRoute(pathname, { isAgreementPortal });

  // Public token/session routes must not initialize authenticated console
  // queries or global keyboard handlers. Apart from avoiding needless 401s,
  // this isolates legal signing from failures in operator-shell behavior.
  // The partner workspace verifies Super Admin access before rendering its own tools.
  if (isBareRoute || pathname === ADMIN_PARTNER_WORKSPACE_PATH || pathname === LEGACY_PARTNER_PREVIEW_PATH) {
    return <div className="bareshell">{children}</div>;
  }

  return <AuthenticatedAppShell pathname={pathname ?? ""}>{children}</AuthenticatedAppShell>;
}

function AuthenticatedAppShell({ children, pathname }: { children: ReactNode; pathname: string }) {
  const router = useRouter();
  const aiOpen = useUI((s) => s.aiOpen);
  const setAiOpen = useUI((s) => s.setAiOpen);
  const sidebarCollapsed = useUI((s) => s.sidebarCollapsed);
  const setSidebarCollapsed = useUI((s) => s.setSidebarCollapsed);
  const theme = useUI((s) => s.theme);
  const setTheme = useUI((s) => s.setTheme);
  const setSearchOpen = useUI((s) => s.setSearchOpen);
  const { isLoaded: authLoaded, isSignedIn } = useConsoleAuth();

  // Rehydrate the user's persisted sidebar choice once, post-mount. Doing
  // this in an effect (rather than at store init) keeps the first client
  // render identical to the server render, avoiding hydration mismatch
  // (React #418/#425) when localStorage says "expanded".
  useEffect(() => {
    const persisted = readPersistedSidebar();
    if (window.matchMedia("(max-width: 760px)").matches) {
      useUI.setState({ sidebarCollapsed: true });
    } else {
      setSidebarCollapsed(persisted);
    }
    setTheme(readPersistedTheme());
  }, [setSidebarCollapsed, setTheme]);
  const { data: user, isLoading: userLoading, isError: userError, isFetching: userFetching, refetch: refetchUser } = useCurrentUser();
  // Flush any pending sign-up consent (from localStorage) into the
  // /legal/accept audit table once the user resolves.
  useRecordPendingConsent();
  useRecordPendingSignupAttribution();
  // One event stream per signed-in tab: server-sent invalidation signals
  // refetch the queries that otherwise wait for their poll interval. Polling
  // stays as the fallback (see lib/liveInvalidation.ts).
  useLiveInvalidation();
  // Hard-gates Role.DEALER_PARTNER access until the Platform Access
  // Agreement is signed. Fetched for every authenticated user (cheap,
  // `required` is false for everyone else) rather than only brokers, so the
  // query is ready the instant a broker's role resolves without a
  // render-order dependency.
  const { data: platformAccessStatus } = useContractStatus(ContractType.PLATFORM_ACCESS);
  const { data: referralProtectionStatus } = useContractStatus(ContractType.REFERRAL_PROTECTION);

  // Mirror the real /auth/me user into the legacy useActiveProfile() shim so
  // older call sites keep working while we migrate them off.
  useEffect(() => {
    _setActiveProfileFromUser(user ?? null);
  }, [user]);

  // Auto-close the AI rail on screen change (per chat2.md final state)
  useEffect(() => { setAiOpen(false); }, [pathname, setAiOpen]);

  // Primary shortcut opens GlobalSearch: Ctrl+K on Windows/Linux, ⌘K on macOS.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isPrimaryShortcut(e, "k")) {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setSearchOpen]);

  // Sidebar manages its own collapsed/expanded width internally now.
  // Reference sidebarCollapsed to keep the dependency tracked (drives
  // the sidebar's transition, not the grid).

  // A session that still owes a required task — setting up two-step
  // verification, for instance — reports isSignedIn === false, because
  // @clerk/backend treats a `pending` session as signed out by default. Clerk
  // renders those tasks under the sign-in route, so bouncing there is correct.
  // /account is excluded because it is where someone lands to satisfy the
  // task, and sending them back to sign-in from it would be a loop.
  const isAccountRoute = pathname.startsWith("/account");
  const [phoneSkipped, setPhoneSkipped] = useState<boolean>(() => (typeof window !== "undefined" ? phoneGateSkipped() : false));

  useEffect(() => {
    if (!isAccountRoute && authLoaded && isSignedIn === false) {
      window.location.assign(SIGN_IN_URL);
    }
  }, [authLoaded, isAccountRoute, isSignedIn]);

  // Ongoing confinement, past the one-time Platform Access signature gate
  // below: a signed dealer partner has no book-of-business (see
  // Role.DEALER_PARTNER's docstring in app/enums.py) and must never render
  // the operator dashboard or any other internal route — via bookmark, deep
  // link, or browser back button. This is defense-in-depth alongside the
  // backend scoping fix (scope_loan_query / scope_client_query / calendar /
  // ai-tasks all deny DEALER_PARTNER by default now); the real enforcement
  // is server-side, this just keeps the UI from ever showing the wrong
  // screen while a redirect races the deny. Hook must run unconditionally
  // (before the isBareRoute/auth early returns below) per Rules of Hooks.
  const isDealerPartnerConfinedRoute =
    pathname.startsWith("/broker") || pathname.startsWith("/profile") || pathname.startsWith("/foreclosure-rescues") || isAccountRoute;
  const referralPartner = isReferralPartner(user?.role);
  const isDealerPartnerOutOfBounds = referralPartner && !isDealerPartnerConfinedRoute;
  const partnerHome = pathname === "/";
  const brokerPortal = pathname.startsWith("/broker/");
  const classifiedFirm = user?.partner_portal_type === "accountant" || user?.partner_portal_type === "broker";
  const firmAgreementRequired = Boolean(referralProtectionStatus && user && (
    classifiedFirm ? referralProtectionStatus.required : requiresFirmAgreementGate(user, referralProtectionStatus)
  ));
  const platformAgreementRequired = (referralPartner || classifiedFirm) && platformAccessStatus?.required;
  const agreementsLoaded = Boolean(platformAccessStatus && referralProtectionStatus);
  const pendingFirmSetup = classifiedFirm && Boolean(platformAgreementRequired || firmAgreementRequired);
  const canCheckFirm = !classifiedFirm || (agreementsLoaded && !pendingFirmSetup);
  const firm = usePartnerFirmWorkspace(
    canCheckFirm && (isDealerPartnerOutOfBounds || (user?.role === Role.BROKER && (partnerHome || brokerPortal))),
  );
  const accountant = firm.data?.company.portal_type === "accountant";
  const partnerRedirect = !firm.checking && ((accountant && partnerHome) || isDealerPartnerOutOfBounds)
    ? accountant ? PARTNER_NEW_FILE_PATH : PARTNER_FILES_PATH
    : null;
  useEffect(() => {
    if (pendingFirmSetup && !isAccountRoute && authLoaded && isSignedIn && user?.account_status === "active" &&
      !user.needs_acknowledgment && (!user.needs_phone || phoneSkipped)) {
      router.replace(PARTNER_ONBOARDING_PATH);
    }
  }, [pendingFirmSetup, isAccountRoute, authLoaded, isSignedIn, user, phoneSkipped, router]);

  useEffect(() => {
    if (partnerRedirect && authLoaded && isSignedIn && user && user.account_status !== "suspended" &&
      !user.needs_acknowledgment && (!user.needs_phone || phoneSkipped) && !platformAgreementRequired && !firmAgreementRequired
      && canCheckFirm) {
      router.replace(partnerRedirect);
    }
  }, [partnerRedirect, authLoaded, isSignedIn, user, phoneSkipped, platformAgreementRequired, firmAgreementRequired, canCheckFirm, router]);
  // A capital partner's only console is the member portal. The API already
  // refuses this role everything outside /api/v1/capital; this keeps the
  // funding chrome from ever drawing for them.
  const isCapitalPartner = user?.role === Role.CAPITAL_PARTNER;
  useEffect(() => {
    if (isCapitalPartner) {
      window.location.replace(CAPITAL_APP_ORIGIN);
    }
  }, [isCapitalPartner]);

  if (!authLoaded || isSignedIn === false) {
    return <div className="bareshell" />;
  }

  // Do not render role-specific chrome until /auth/me has resolved. The
  // least-privileged fallback is correct for legacy hooks, but showing the
  // client sidebar here makes a real super-admin look scoped while the account
  // lookup is still pending or failed.
  if (userLoading || !user) {
    return (
      <div className="bareshell">
        {userError ? (
          <div style={{ maxWidth: 520, margin: "18vh auto", padding: 24, textAlign: "center" }}>
            <h1 style={{ fontSize: 22, margin: "0 0 8px" }}>Account access could not be loaded</h1>
            {/* This screen used to be a dead end: no button, and the only way out
                was to retype the URL. Its most common cause is not an expired
                session at all — it is the API being briefly unreachable (a deploy
                restart), which the browser reports as a CORS failure because the
                proxy's 502 carries no allow-origin header. Retrying fixes that
                without making anyone sign in again, so retry leads and sign-in
                stays as the answer when the session really is the problem. */}
            <p style={{ color: "var(--muted)", margin: "0 0 18px" }}>
              The console could not read your role. This is usually a brief connection
              problem — try again first, and sign in again only if it keeps failing.
            </p>
            <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn pri"
                onClick={() => { void refetchUser(); }}
                disabled={userFetching}
              >
                {userFetching ? "Trying again..." : "Try again"}
              </button>
              <a className="btn" href={SIGN_IN_URL}>Sign in again</a>
            </div>
          </div>
        ) : null}
      </div>
    );
  }

  if (user.account_status === "suspended") {
    return (
      <div className="bareshell">
        <div style={{ maxWidth: 520, margin: "18vh auto", padding: 24, textAlign: "center" }}>
          <h1 style={{ fontSize: 22, margin: "0 0 8px" }}>Account suspended</h1>
          <p style={{ color: "var(--muted)", margin: 0 }}>Contact your administrator to restore this login.</p>
        </div>
      </div>
    );
  }

  // A team login whose console list (from the server) does not include
  // Funding: today only a field rep without the Funding chip. Absent list
  // (older backend) → no notice. /account stays reachable.
  const lacksFundingConsole = OPERATOR_CONSOLE_ROLES.has(user.role) && Array.isArray(user.consoles) && !user.consoles.some((c) => c.key === "funding");
  if (lacksFundingConsole && !isAccountRoute) {
    return <ConsoleAccessNotice consoles={user.consoles ?? []} />;
  }

  // The platform-document acknowledgment, before the phone: the Privacy
  // Policy is one of the documents and it governs the number the next screen
  // collects. /account stays reachable for Clerk's own task pages.
  if (user.needs_acknowledgment && !isAccountRoute) {
    return <AcknowledgmentGate />;
  }

  // The one-time mobile number, before any chrome. /account stays reachable so
  // Clerk's own task pages are never behind a second gate.
  if (user.needs_phone && !isAccountRoute && !phoneSkipped) {
    return <PhoneRequiredGate onSkip={() => setPhoneSkipped(true)} />;
  }

  const spaces = clientWorkspaces(user);
  const servicingOnly = !!spaces && !spaces.funding;
  const fixedLight = pathname.startsWith("/loan-portal") || servicingOnly;
  if (spaces && !spaces.funding && !spaces.loans && !spaces.auditUrl && !isAccountRoute) {
    return <ConsoleAccessNotice consoles={[]} />;
  }

  // Hard block: a dealer partner with no signed Platform Access Agreement
  // sees only the gate, never the sidebar/topbar/routes, until they sign.
  // Enforcement also lives server-side (_require_dealer_partner on every
  // broker endpoint checks both this AND the company's Referral Protection
  // Agreement) — this is the UX half of that guarantee, not the only one.
  if (pendingFirmSetup && !isAccountRoute) {
    return <div className="bareshell" role="status">Opening your agreement setup…</div>;
  }
  if (classifiedFirm && !isAccountRoute && !agreementsLoaded) {
    return <div className="bareshell" style={{ padding: "18vh 20px" }}>
      <div className="card" style={{ maxWidth: 620, margin: "0 auto" }}>
        <h1>Check your firm agreements</h1>
        <a className="btn pri" href={PARTNER_ONBOARDING_PATH}>Open agreement setup</a>
      </div>
    </div>;
  }
  if (!isAccountRoute && platformAgreementRequired) {
    return <PlatformAccessGate />;
  }

  if (!isAccountRoute && referralProtectionStatus && firmAgreementRequired) {
    const ownerRequired = referralProtectionStatus.owner_signing_required;
    return (
      <div className="bareshell" style={{ padding: "18vh 20px" }}>
        <div className="card" style={{ maxWidth: 620, margin: "0 auto" }}>
          <span className="eyebrow">Firm enrollment</span>
          <h1>Referral Protection Agreement required</h1>
          {ownerRequired && !referralProtectionStatus.can_sign_as_owner ? (
            <p className="sub">Your approved firm owner must sign the company agreement before your workspace can open.</p>
          ) : (
            <>
              <p className="sub">An authorized firm representative must complete the company agreement before the referral workspace can open.</p>
              <a className="btn pri" href={ownerRequired ? OWNER_REFERRAL_AGREEMENT_PATH : "/agreement/referral-protection"}>Review company agreement</a>
            </>
          )}
        </div>
      </div>
    );
  }

  if (isDealerPartnerOutOfBounds || (partnerHome && (firm.checking || accountant)) || (brokerPortal && firm.checking)) {
    return <div className="bareshell" role="status">Opening your workspace…</div>;
  }

  if ((referralPartner || accountant) && brokerPortal) {
    return <div className="bareshell"><MfaBanner />{children}</div>;
  }

  const content = (
    // `.app` ships `min-height: 100vh`; the console pins it to exactly the
    // viewport instead so <main> below can be the only scroller. That
    // correction lives in app-extras.css, not here.
    <div className={sidebarCollapsed ? "app app--collapsed" : "app"} data-dark={!fixedLight && theme === "dark" ? "1" : undefined}>
      {user.role === Role.CLIENT && spaces?.funding && !isAccountRoute ? <CapitalReadinessClaimGate key={user.id} user={user} /> : null}
      <Sidebar />
      {/* min-height:0 + minWidth:0 are REQUIRED on the flex column so the
          inner <main> can actually shrink and scroll instead of pushing the
          page taller than the viewport. Without min-height:0 the column
          grows to fit children's content and the whole document scrolls. */}
      <div style={{ display: "flex", flexDirection: "column", minWidth: 0, minHeight: 0 }}>
        <LeadResponseProvider>
          <TopBar />
          <LeadResponseAlert />
          {/* The rail is a flex SIBLING of the scroll area, not a grid column.
              As a column it animated grid-template-columns and reflowed the page
              underneath every time Elara opened. */}
          <div style={{ display: "flex", minWidth: 0, minHeight: 0, flex: 1 }}>
            <main
              className="content content--wide"
              style={{ flex: 1, minWidth: 0, overflowY: "auto", overflowX: "hidden" }}
            >
              {/* Above the page, not inside it: the prompt has to be visible
                  wherever you land, not only on one screen you might not open. */}
              <MfaBanner />
              {children}
            </main>
            {!servicingOnly && <AIRail />}
          </div>
        </LeadResponseProvider>
      </div>
      <MobileBottomNav />
      {!servicingOnly && <GlobalSearch />}
    </div>
  );
  if (!spaces || isAccountRoute) return content;
  return <ClientWorkspaceEntry key={user.id} userId={user.id} auditUrl={spaces.auditUrl} funding={spaces.funding} loans={spaces.loans}>
    {content}
  </ClientWorkspaceEntry>;
}
