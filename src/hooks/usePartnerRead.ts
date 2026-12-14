"use client";

import { useId } from "react";
import { useQuery } from "@tanstack/react-query";
import { isReferralPartner } from "@/lib/roleAccess";
import type { PartnerWorkspace } from "@/lib/partnerWorkspace";
import { usePartnerApi } from "./usePartnerApi";

const firmPath = "/partner-workspace/me";

export function usePartnerFirmWorkspace(enabled = true) {
  const { call, identity, enabled: actorAllowed, viewer } = usePartnerApi();
  const user = viewer.data;
  const candidate = actorAllowed && user?.account_status !== "suspended" &&
    (isReferralPartner(user?.role) || (user?.role === "broker" && Boolean(user.referral_partner_company_id)));
  const allowed = enabled && candidate;
  const query = useQuery({
    queryKey: ["partner-workspace", identity, firmPath, "shared"],
    queryFn: ({ signal }) => call<PartnerWorkspace>(firmPath, { signal }),
    enabled: allowed,
    staleTime: 0,
    retry: false,
  });
  const data = allowed && !query.isError ? query.data : undefined;
  return {
    ...query, data, identity,
    eligible: Boolean(data?.company),
    checking: enabled && (!viewer.authReady || (candidate && query.isPending)),
  };
}

export function usePartnerRead<T>(path: string, enabled = true, fileId?: string) {
  const { call, identity, enabled: actorAllowed, viewer, cockpit } = usePartnerApi(fileId);
  const firmPathRequested = path.startsWith("/partner-workspace");
  const broker = viewer.data?.role === "broker";
  const firm = usePartnerFirmWorkspace(firmPathRequested && broker);
  const allowed = actorAllowed && (cockpit || !firmPathRequested || isReferralPartner(viewer.data?.role) || (broker && firm.eligible));
  const authorityRead = path.endsWith("/partner-authority");
  const filesRead = path.startsWith("/partner-workspace/files?");
  const submittedFileRead = /^\/partner-workspace\/files\/[^/?]+$/.test(path);
  const reader = useId();
  // Check newly mounted private file lists and financial readers against current access.
  const query = useQuery({
    queryKey: ["partner-workspace", identity, path, authorityRead ? reader : "shared"],
    queryFn: ({ signal }) => call<T>(path, { signal }),
    enabled: allowed && enabled,
    staleTime: authorityRead || filesRead || submittedFileRead ? 0 : 15_000,
    gcTime: cockpit || authorityRead || submittedFileRead ? 0 : 300_000,
    retry: false,
    refetchInterval: (authorityRead || submittedFileRead) && enabled ? 30_000 : false,
    refetchIntervalInBackground: false,
    refetchOnMount: authorityRead || filesRead || submittedFileRead ? "always" : true,
  });
  return { ...query, data: allowed && !query.isError ? query.data : undefined, identity };
}
