"use client";
import { useSearchParams } from "next/navigation";
import { useCurrentUser } from "@/hooks/useApi";
import { isReferralPartner } from "@/lib/roleAccess";
import { partnerViewerKey } from "@/lib/partnerWorkspace";
import { PartnerApplicationWorkspace } from "@/components/broker/workspace/PartnerApplicationWorkspace";
export default function PartnerApplicationPage() {
  const viewer = useCurrentUser(), search = useSearchParams(), scope = partnerViewerKey(viewer), id = search.get("draft");
  if (!scope) return <p>Checking your firm workspace…</p>;
  if (!isReferralPartner(viewer.data?.role)) return <p>Prepared client drafts require an authorized referral firm workspace. Existing originator applications remain available in Files.</p>;
  if (id && !/^[a-f0-9-]{36}$/i.test(id)) return <p>This application draft reference is not valid.</p>;
  return <PartnerApplicationWorkspace key={`${scope}:${id || "new"}`} initialId={id} campaign={search.get("campaign") === "tax-season-2027" ? "tax-season-2027" : null} />;
}
