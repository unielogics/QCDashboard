"use client";

import { useEffect, useState, type ReactNode } from "react";
import { readPendingCapitalReadinessHandoff } from "@/lib/capitalReadinessHandoff";

// Mounted once per authenticated client after access checks. A direct link
// into Funding takes precedence. Once inside Funding the client can navigate
// to its dashboard without being sent back to Capital OS on every click.
export function ClientWorkspaceEntry({ userId, auditUrl, funding, children }: {
  userId: string;
  auditUrl: string;
  funding: boolean;
  children: ReactNode;
}) {
  const [entered, setEntered] = useState(false);
  useEffect(() => {
    if (entered && funding) return;
    const { pathname, origin, search } = window.location;
    if (funding && (pathname !== "/" || new URLSearchParams(search).get("workspace") === "loans" ||
        readPendingCapitalReadinessHandoff(userId)?.answers.businessType === "main_street" ||
        origin === auditUrl)) {
      setEntered(true);
      return;
    }
    if (origin !== auditUrl) window.location.replace(auditUrl);
  }, [entered, funding, userId, auditUrl]);
  if (entered && funding) return <>{children}</>;
  return <div className="bareshell" role="status">Opening Capital OS…</div>;
}
