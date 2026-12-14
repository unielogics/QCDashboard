"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AdminPartnerWorkspaceFrame } from "@/components/broker/workspace/AdminPartnerWorkspaceFrame";
import { AdminPartnerWorkspacePanel } from "@/components/broker/workspace/AdminPartnerWorkspacePanel";
import { useCurrentUser } from "@/hooks/useApi";
import { adminPartnerWorkspaceAccount, adminPartnerWorkspacePanel } from "@/lib/adminPartnerWorkspace";
import { SIGN_IN_URL } from "@/lib/appUrl";
import { useConsoleAuth } from "@/lib/consoleAuth";
import { Role } from "@/lib/enums.generated";
import { partnerFirstName } from "@/lib/partnerWorkspace";

function PartnerWorkspaceRoute() {
  const auth = useConsoleAuth();
  const viewer = useCurrentUser();
  const params = useSearchParams();
  const user = viewer.data;

  if (auth.isLoaded && !auth.isSignedIn) {
    return <main className="content"><p>Sign in to open the partner workspace.</p><a href={SIGN_IN_URL}>Sign in</a></main>;
  }
  if (viewer.isError) {
    return <main className="content"><p>Administrator access could not be verified.</p><Link href="/">Return to Funding</Link></main>;
  }
  if (!viewer.authReady || !viewer.authScope || viewer.isPending) {
    return <main className="content" role="status">Checking administrator access…</main>;
  }
  if (!user || user.role !== Role.SUPER_ADMIN || user.account_status !== "active") {
    return <main className="content"><p>The partner workspace is available to Super Admins.</p><Link href="/">Return to Funding</Link></main>;
  }
  if (user.needs_acknowledgment) {
    return <main className="content"><p>Complete account setup before opening the partner workspace.</p><Link href="/">Return to Funding</Link></main>;
  }

  const account = adminPartnerWorkspaceAccount(params.get("account"));
  const panel = adminPartnerWorkspacePanel(account, params.get("panel"));
  return (
    <AdminPartnerWorkspaceFrame
      key={JSON.stringify([viewer.authScope, user.id, account])}
      account={account}
      panel={panel}
      selectedId={params.get("firm")}
      authScope={viewer.authScope}
      firstName={partnerFirstName(user)}
    >
      {context => <AdminPartnerWorkspacePanel {...context} />}
    </AdminPartnerWorkspaceFrame>
  );
}

export default function AdminPartnerWorkspacePage() {
  return (
    <Suspense fallback={<main className="content" role="status">Loading partner workspace…</main>}>
      <PartnerWorkspaceRoute />
    </Suspense>
  );
}
