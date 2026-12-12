"use client";

import Link from "next/link";
import { PartnerTeamView } from "@/components/broker/workspace/PartnerTeamView";
import { usePartnerFirmWorkspace } from "@/hooks/usePartnerRead";

export default function PartnerTeamPage() {
  const workspace = usePartnerFirmWorkspace();
  if (workspace.checking) return <p role="status">Checking your firm workspace…</p>;
  if (!workspace.eligible) return <p>This firm workspace is available to eligible partners. <Link href="/pipeline">Open your existing pipeline</Link></p>;
  return <PartnerTeamView key={workspace.identity} />;
}
