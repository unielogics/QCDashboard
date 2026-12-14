"use client";

import { SignInButton } from "@clerk/nextjs";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { AgreementMasthead } from "@/components/agreements/AgreementMasthead";
import { firmOwnerAgreementContinuation, OWNER_REFERRAL_AGREEMENT_URL } from "@/lib/referralAgreement";
import { ReferralProtectionForm, type ReferralOwnerContext, type ReviewedReferralAgreement } from "@/components/agreements/ReferralProtectionForm";
import styles from "@/components/agreements/AgreementPortal.module.css";
import portal from "@/components/broker/workspace/PartnerPortal.module.css";
import type { ContractAgreementRead } from "@/hooks/useApi";
import { usePartnerApi } from "@/hooks/usePartnerApi";
import { ApiError } from "@/lib/api";
import { useConsoleAuth } from "@/lib/consoleAuth";

const ownerRoute = "/contracts/referral-protection/owner";

function OwnerAgreementMessage({ children }: { children: ReactNode }) {
  return (
    <div className={portal.theme + " " + styles.page}>
      <AgreementMasthead />
      <main className={portal.container + " " + portal.content}>
        <section className={styles.message}>{children}</section>
      </main>
    </div>
  );
}

export default function OwnerReferralProtectionPage() {
  const auth = useConsoleAuth();
  const client = useQueryClient();
  const { call, identity, enabled, viewer } = usePartnerApi("referral-protection-owner");
  const context = useQuery({
    queryKey: ["referral-protection-owner", identity],
    queryFn: ({ signal }) => call<ReferralOwnerContext>(ownerRoute + "/context", { signal }),
    enabled: enabled && auth.isSignedIn === true,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });

  if (!auth.isLoaded || (auth.isSignedIn && viewer.isPending && !viewer.isError)) {
    return <OwnerAgreementMessage><p role="status">Checking your firm account…</p></OwnerAgreementMessage>;
  }
  if (!auth.isSignedIn) {
    return (
      <OwnerAgreementMessage>
        <h1>Sign in to your firm account</h1>
        <p>The approved firm owner can review and sign the company agreement after signing in.</p>
        <SignInButton mode="redirect" forceRedirectUrl={OWNER_REFERRAL_AGREEMENT_URL}>
          <button className={portal.primary} type="button">Sign in</button>
        </SignInButton>
      </OwnerAgreementMessage>
    );
  }
  if (viewer.isError) {
    return <OwnerAgreementMessage>
      <h1>Could not verify your account</h1>
      <button className={portal.primary} type="button" onClick={() => void viewer.refetch()}>Try again</button>
    </OwnerAgreementMessage>;
  }

  const denied = context.error instanceof ApiError && [401, 403, 404].includes(context.error.status);
  if (!enabled || denied) {
    return <OwnerAgreementMessage>
      <h1>Firm owner access required</h1>
      <p>The approved firm owner must sign this agreement. Contact your firm owner or Qualified Commercial if you need access.</p>
    </OwnerAgreementMessage>;
  }
  if (context.isError) {
    return <OwnerAgreementMessage>
      <h1>Could not verify firm owner access</h1>
      <button className={portal.primary} type="button" onClick={() => void context.refetch()}>Try again</button>
    </OwnerAgreementMessage>;
  }
  const owner = context.data;
  if (!owner) {
    return <OwnerAgreementMessage><p role="status">Checking firm owner access…</p></OwnerAgreementMessage>;
  }
  if (owner.signed_at) {
    const next = firmOwnerAgreementContinuation(owner);
    return <OwnerAgreementMessage>
      <h1>Agreement signed</h1>
      <p>The agreement for <strong>{owner.company_name}</strong> is already signed{owner.contract_number ? <> and recorded as <strong>{owner.contract_number}</strong></> : null}.</p>
      {owner.certificate_download_url ? <a href={owner.certificate_download_url} download className={portal.primary}>Download signed PDF</a> : null}
      <a href={next.href}>{next.label}</a>
    </OwnerAgreementMessage>;
  }

  return (
    <ReferralProtectionForm
      key={identity + ":" + owner.company_id}
      owner={owner}
      onRender={fieldValues => call<ReviewedReferralAgreement>(ownerRoute + "/render", {
        method: "POST",
        body: JSON.stringify({ field_values: fieldValues }),
      })}
      onSign={async (signature, rendered) => {
        if (!rendered.document_hash || !rendered.document_version) {
          throw new Error("Review the current agreement before signing.");
        }
        const result = await call<ContractAgreementRead>(ownerRoute + "/sign", {
          method: "POST",
          body: JSON.stringify({
            typed_name: signature.typed_name,
            esign_consent: signature.esign_consent,
            signature_data_url: signature.signature_data_url,
            field_values: signature.field_values,
            document_version: rendered.document_version,
            document_hash: rendered.document_hash,
          }),
        });
        void client.invalidateQueries({ queryKey: ["contract-status"] });
        void client.invalidateQueries({ queryKey: ["auth-me"] });
        void client.invalidateQueries({ queryKey: ["partner-workspace"] });
        void client.invalidateQueries({ queryKey: ["partner-onboarding"] });
        return result;
      }}
    />
  );
}
