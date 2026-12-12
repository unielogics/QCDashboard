"use client";

import { ReferralProtectionForm } from "@/components/agreements/ReferralProtectionForm";
import { useRenderContract, useSignReferralProtection } from "@/hooks/useApi";
import { ContractType } from "@/lib/enums.generated";

export default function PublicReferralProtectionPage() {
  const render = useRenderContract();
  const sign = useSignReferralProtection();

  return <ReferralProtectionForm
    onRender={fieldValues => render.mutateAsync({ contractType: ContractType.REFERRAL_PROTECTION, fieldValues })}
    onSign={signature => sign.mutateAsync(signature)}
  />;
}
