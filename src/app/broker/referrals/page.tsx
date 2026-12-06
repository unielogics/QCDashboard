"use client";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { useCurrentUser } from "@/hooks/useApi";
import { partnerViewerKey } from "@/lib/partnerWorkspace";
import { isReferralPartner } from "@/lib/roleAccess";
import { Tabs } from "@/components/design-system/Tabs";
import { PartnerReferralCases } from "@/components/broker/workspace/PartnerReferralCases";
import { PartnerReferralPreferences } from "@/components/broker/workspace/PartnerReferralPreferences";

export default function ReferralWorkspacePage() {
  const viewer = useCurrentUser(), scope = partnerViewerKey(viewer);
  if (!scope) return <p>Checking your firm workspace…</p>;
  if (!isReferralPartner(viewer.data?.role)) return <p>Local introductions are managed in an authorized referral firm workspace.</p>;
  return <ReferralWorkspace key={scope} />;
}
function ReferralWorkspace() {
  const search = useSearchParams(), [tab, setTab] = useState<"introductions" | "preferences">(search.get("view") === "preferences" ? "preferences" : "introductions");
  return <div className="grid g16"><Tabs value={tab} onChange={setTab} options={[{ id: "introductions", label: "Introductions" }, { id: "preferences", label: "Firm preferences" }]} />{tab === "preferences" ? <PartnerReferralPreferences /> : <PartnerReferralCases />}</div>;
}
