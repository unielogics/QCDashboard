"use client";

import { createContext } from "react";

export const PartnerCockpitFirm = createContext<string | null>(null);

export function partnerCockpitPath(path: string, firmId: string) {
  const queryAt = path.indexOf("?");
  const pathname = queryAt < 0 ? path : path.slice(0, queryAt);
  const params = new URLSearchParams(queryAt < 0 ? "" : path.slice(queryAt + 1));
  params.set("company_id", firmId);
  if (pathname.startsWith("/partner-workspace/earnings")) params.set("cockpit", "true");
  return pathname + "?" + params.toString();
}
