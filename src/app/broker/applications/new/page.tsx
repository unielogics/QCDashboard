"use client";
import { useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { useCurrentUser } from "@/hooks/useApi";
import { usePartnerFirmWorkspace } from "@/hooks/usePartnerRead";
import { partnerViewerKey } from "@/lib/partnerWorkspace";
import { PartnerApplicationWorkspace } from "@/components/broker/workspace/PartnerApplicationWorkspace";
export default function PartnerApplicationPage() {
  const viewer = useCurrentUser(), search = useSearchParams(), scope = partnerViewerKey(viewer), id = search.get("draft");
  const firm = usePartnerFirmWorkspace();
  const handoff = useRef<{ scope: string; id: string; ein: string; files: File[] } | null>(null);
  const staged = handoff.current?.scope === scope && handoff.current.id === id ? handoff.current : null;
  useEffect(() => {
    if (handoff.current && (handoff.current.scope !== scope || handoff.current.id !== id)) handoff.current = null;
  }, [scope, id]);
  if (!scope || firm.checking) return <p role="status">Checking your firm workspace…</p>;
  if (!firm.eligible) return <p>Prepared client drafts require an authorized referral firm workspace. Existing originator applications remain available in Files.</p>;
  if (id && !/^[a-f0-9-]{36}$/i.test(id)) return <p>This application draft reference is not valid.</p>;
  return <PartnerApplicationWorkspace key={`${scope}:${id || "new"}`} initialId={id}
    startAtBusiness={search.get("step") === "business"} startAtReview={search.get("step") === "review"}
    campaign={search.get("campaign") === "tax-season-2027" ? "tax-season-2027" : null}
    compactSubmittedFile={firm.data?.company.portal_type === "accountant"}
    carriedEin={staged?.ein} carriedFiles={staged?.files}
    onDraftCreated={(draftId, ein, files) => { handoff.current = { scope, id: draftId, ein, files }; }}
    onEinHandled={() => { if (handoff.current?.scope === scope && handoff.current.id === id) handoff.current.ein = ""; }}
    onStagedFilesChanged={files => { if (handoff.current?.scope === scope && handoff.current.id === id) handoff.current.files = files; }} />;
}
