"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { PartnerPortalPreview } from "@/components/broker/workspace/preview/PartnerPortalPreview";
import { PartnerPreviewNewFile, PartnerPreviewPayments } from "@/components/broker/workspace/preview/PartnerPreviewPanels";
import { ConsoleSwitcher } from "@/components/shell/ConsoleSwitcher";
import { useCurrentUser } from "@/hooks/useApi";
import { SIGN_IN_URL } from "@/lib/appUrl";
import { useConsoleAuth } from "@/lib/consoleAuth";
import { Role } from "@/lib/enums.generated";
import type { PartnerPreviewAccount, PartnerPreviewPanel } from "@/lib/partnerPreview";

function PartnerPreview() {
  const auth = useConsoleAuth();
  const viewer = useCurrentUser();
  const params = useSearchParams();
  const user = viewer.data;

  if (auth.isLoaded && !auth.isSignedIn) {
    return <main className="content"><p>Sign in to open your administrator preview.</p><a href={SIGN_IN_URL}>Sign in</a></main>;
  }
  if (viewer.isError) {
    return <main className="content"><p>Administrator access could not be verified.</p><Link href="/">Return to Funding</Link></main>;
  }
  if (!viewer.authReady || !viewer.authScope || viewer.isPending) {
    return <main className="content" role="status">Checking administrator access…</main>;
  }
  if (!user || user.role !== Role.SUPER_ADMIN || user.account_status === "suspended") {
    return <main className="content"><p>Account previews are available to administrators.</p><Link href="/">Return to Funding</Link></main>;
  }

  if (user.needs_acknowledgment) {
    return <main className="content"><p>Complete your account setup before opening the preview.</p><Link href="/">Return to Funding</Link></main>;
  }

  const account: PartnerPreviewAccount = params.get("account") === "broker" ? "broker" : "cpa";
  const requestedPanel = params.get("panel");
  const panel: PartnerPreviewPanel = requestedPanel === "new" || requestedPanel === "payments" ? requestedPanel : "files";

  return (
    <PartnerPortalPreview
      key={account}
      account={account}
      panel={panel}
      accountSwitcher={<ConsoleSwitcher consoles={user.consoles} current={account} showPartnerPreviews />}
    >
      {panel === "new" && <PartnerPreviewNewFile />}
      {panel === "payments" && <PartnerPreviewPayments account={account} />}
    </PartnerPortalPreview>
  );
}

export default function PartnerPreviewPage() {
  return (
    <Suspense fallback={<main className="content" role="status">Loading account preview…</main>}>
      <PartnerPreview />
    </Suspense>
  );
}
