"use client";
import { useSearchParams } from "next/navigation";
import { useCurrentUser } from "@/hooks/useApi";
import { usePartnerFirmWorkspace } from "@/hooks/usePartnerRead";
import { partnerViewerKey } from "@/lib/partnerWorkspace";
import { PartnerApplicationWorkspace } from "@/components/broker/workspace/PartnerApplicationWorkspace";
export default function PartnerApplicationPage() {
  const viewer = useCurrentUser(), search = useSearchParams(), scope = partnerViewerKey(viewer), id = search.get("draft");
  const firm = usePartnerFirmWorkspace();
  if (!scope || firm.checking) return <p role="status">Checking your firm workspace…</p>;
  if (!firm.eligible) return <p>Prepared client drafts require an authorized referral firm workspace. Existing originator applications remain available in Files.</p>;
  if (id && !/^[a-f0-9-]{36}$/i.test(id)) return <p>This application draft reference is not valid.</p>;
  return <PartnerApplicationWorkspace key={`${scope}:${id || "new"}`} initialId={id} startAtBusiness={search.get("step") === "business"} campaign={search.get("campaign") === "tax-season-2027" ? "tax-season-2027" : null} />;
}
