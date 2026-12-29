"use client";

import { useEffect, useState, type ReactNode } from "react";
import { readPendingCapitalReadinessHandoff } from "@/lib/capitalReadinessHandoff";
import { usePathname } from "next/navigation";

// Mounted once per authenticated client after access checks. A direct link
// into Funding takes precedence. Once inside Funding the client can navigate
// to its dashboard without being sent back to Capital OS on every click.
export function ClientWorkspaceEntry({ userId, auditUrl, funding, loans = false, children }: {
  userId: string;
  auditUrl: string | null;
  funding: boolean;
  loans?: boolean;
  children: ReactNode;
}) {
  const [entered, setEntered] = useState(false);
  const path = usePathname();
  const servicingRoute = path === "/loan-portal" || path.startsWith("/loan-portal/") || path === "/messages";
  const allowed = funding || (loans && servicingRoute);
  useEffect(() => {
    if (entered && allowed) return;
    const { pathname, origin, search } = window.location;
    if (allowed && (pathname !== "/" || !auditUrl || new URLSearchParams(search).get("workspace") === "loans" ||
        readPendingCapitalReadinessHandoff(userId)?.answers.businessType === "main_street" ||
        origin === auditUrl)) {
      setEntered(true);
      return;
    }
    if (loans && (!auditUrl || pathname !== "/")) window.location.replace("/loan-portal");
    else if (auditUrl && origin !== auditUrl) window.location.replace(auditUrl);
  }, [entered, funding, loans, allowed, path, userId, auditUrl]);
  if (entered && allowed) return <>{children}</>;
  return <div className="bareshell" role="status">Opening your workspace…</div>;
}
