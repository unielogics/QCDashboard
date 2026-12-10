"use client";

import type { ReactNode } from "react";
import dynamic from "next/dynamic";
import { Panel } from "@/components/ds";

const MiddeskSandboxResearch = dynamic(() => import("@/components/file/MiddeskSandboxResearch").then(module => module.MiddeskSandboxResearch));

function renderUnavailable(content: ReactNode) {
  return <Panel title="Extended Research" sub="Middesk sandbox monitoring">{content}</Panel>;
}

export function LoanMiddeskResearch({ profileId }: { profileId: string | null | undefined }) {
  return <MiddeskSandboxResearch profileId={profileId ?? null} monitoringOnly fallback={renderUnavailable} />;
}
