"use client";

import { SignInButton } from "@clerk/nextjs";
import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { AgreementMasthead } from "@/components/agreements/AgreementMasthead";
import styles from "@/components/agreements/AgreementPortal.module.css";
import { PlatformAccessGate } from "@/components/broker/PlatformAccessGate";
import portal from "@/components/broker/workspace/PartnerPortal.module.css";
import { AcknowledgmentGate } from "@/components/shell/AcknowledgmentGate";
import { PhoneRequiredGate } from "@/components/shell/PhoneRequiredGate";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { ApiError } from "@/lib/api";
import { useConsoleAuth } from "@/lib/consoleAuth";
import {
  OWNER_REFERRAL_AGREEMENT_URL,
  PARTNER_ONBOARDING_URL,
  partnerAgreementLanding,
} from "@/lib/referralAgreement";

type PartnerOnboardingStatus = {
  firm_name: string;
  portal_type: "accountant" | "broker";
  member_kind: "owner" | "staff";
  platform_signed: boolean;
  firm_signed: boolean;
  workspace_ready: boolean;
};

function AgreementSetupFrame({ children }: { children: ReactNode }) {
  return <div className={portal.theme + " " + styles.page}>
    <AgreementMasthead />
    <main className={portal.container + " " + portal.content}>{children}</main>
  </div>;
}

export default function PartnerOnboardingPage() {
  const auth = useConsoleAuth();
  const viewer = useCurrentUser();
  const api = useAuthedApi();
  const [showPlatformAgreement, setShowPlatformAgreement] = useState(false);
  const user = viewer.data;
  const accountReady = user?.account_status === "active" && !user.needs_acknowledgment && !user.needs_phone;
  const status = useQuery({
    queryKey: ["partner-onboarding", viewer.authScope, user?.id, user?.referral_partner_company_id],
    queryFn: ({ signal }) => api<PartnerOnboardingStatus>("/contracts/partner-onboarding/status", { signal }),
    enabled: auth.isSignedIn === true && Boolean(viewer.authScope) && accountReady,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchInterval: query => query.state.data && !query.state.data.workspace_ready ? 30000 : false,
    refetchIntervalInBackground: false,
  });

  if (auth.isSignedIn && user?.account_status === "active") {
    if (user.needs_acknowledgment) return <AgreementSetupFrame><AcknowledgmentGate /></AgreementSetupFrame>;
    if (user.needs_phone) return <AgreementSetupFrame><PhoneRequiredGate /></AgreementSetupFrame>;
  }

  let content: ReactNode;
  if (!auth.isLoaded || (auth.isSignedIn && (!viewer.authReady || viewer.isPending) && !viewer.isError)) {
    content = <p role="status">Checking your firm account…</p>;
  } else if (!auth.isSignedIn) {
    content = <>
      <h1>Sign in to your firm account</h1>
      <p>Use the email address from your Teams invitation.</p>
      <SignInButton mode="redirect" forceRedirectUrl={PARTNER_ONBOARDING_URL}>
        <button className={portal.primary} type="button">Sign in</button>
      </SignInButton>
    </>;
  } else if (viewer.isError) {
    content = <>
      <h1>Could not verify your account</h1>
      <button className={portal.primary} type="button" onClick={() => void viewer.refetch()}>Try again</button>
    </>;
  } else if (!accountReady || (status.error instanceof ApiError && [401, 403, 404].includes(status.error.status))) {
    content = <>
      <h1>Firm account access required</h1>
      <p>Ask your firm administrator or Qualified Commercial to confirm your Teams invitation and firm membership.</p>
    </>;
  } else if (status.isError) {
    content = <>
      <h1>Could not load your agreements</h1>
      <button className={portal.primary} type="button" onClick={() => void status.refetch()}>Try again</button>
    </>;
  } else if (!status.data) {
    content = <p role="status">Loading your agreement status…</p>;
  } else if (showPlatformAgreement && !status.data.platform_signed) {
    return <AgreementSetupFrame>
      <PlatformAccessGate onBack={() => setShowPlatformAgreement(false)} onSigned={() => {
        setShowPlatformAgreement(false);
        void status.refetch();
      }} />
    </AgreementSetupFrame>;
  } else {
    const setup = status.data;
    const landing = partnerAgreementLanding(setup.portal_type);
    content = <>
      <h1>Finish setting up your firm account</h1>
      <p>{setup.firm_name}</p>
      <ol className={styles.setupRows}>
        <li>
          <h2>Platform Access Agreement</h2>
          {setup.platform_signed ? <p>Signed</p> : <>
            <p>Each team member signs their own agreement.</p>
            <button className={portal.primary} type="button" onClick={() => setShowPlatformAgreement(true)}>Review your Platform Access Agreement</button>
          </>}
        </li>
        <li>
          <h2>Referral Protection Agreement</h2>
          {setup.firm_signed ? <p>Signed</p> : setup.member_kind === "owner" ? <>
            <p>Review and sign the agreement for your firm.</p>
            <a className={portal.primary} href={OWNER_REFERRAL_AGREEMENT_URL}>Review company agreement</a>
          </> : <>
            <p>Your approved firm owner must sign the company agreement.</p>
            <button type="button" className="btn" disabled={status.isFetching} onClick={() => void status.refetch()}>Check agreement status</button>
          </>}
        </li>
      </ol>
      {setup.workspace_ready && <a className={portal.primary} href={landing.href}>{landing.label}</a>}
    </>;
  }
  return <AgreementSetupFrame><section className={styles.message}>{content}</section></AgreementSetupFrame>;
}
