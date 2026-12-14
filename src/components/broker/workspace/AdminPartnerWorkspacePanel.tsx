"use client";

import { useRef } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Callout } from "@/components/ds";
import { PartnerCockpitFirm } from "@/lib/partnerCockpit";
import { PartnerApplicationWorkspace } from "./PartnerApplicationWorkspace";
import { PartnerEarningsView } from "./PartnerEarningsView";
import { PartnerFileDirectory } from "./PartnerFileDirectory";
import type { AdminPartnerWorkspacePanelProps } from "./AdminPartnerWorkspaceFrame";
import styles from "./PartnerPortal.module.css";

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

export function AdminPartnerWorkspacePanel(props: AdminPartnerWorkspacePanelProps) {
  return <PartnerCockpitFirm.Provider value={props.firm.id}>
    <FirmCockpitPanel key={props.firm.id} {...props} />
  </PartnerCockpitFirm.Provider>;
}

function FirmCockpitPanel({ firm, panel, filesHref, newFileHref }: AdminPartnerWorkspacePanelProps) {
  const router = useRouter();
  const params = useSearchParams();
  const handoff = useRef<{ id: string; ein: string; files: File[] } | null>(null);
  const draftId = params.get("draft");
  const submitted = params.get("submitted");
  const draftHref = (id: string) => newFileHref + "&draft=" + encodeURIComponent(id);
  const fileHref = (id: string) => filesHref + "&submitted=" + encodeURIComponent(id);
  const staged = handoff.current?.id === draftId ? handoff.current : null;

  if (panel === "payments") {
    return <div className={styles.theme + " " + styles.container + " " + styles.content}>
      <PartnerEarningsView fileHref={fileHref} />
    </div>;
  }
  if (panel === "files") {
    return <PartnerFileDirectory initialStatus="all" compactSubmittedFiles
      submittedLinkId={submitted && uuid.test(submitted) ? submitted : null}
      onCloseSubmittedLink={() => router.replace(filesHref)}
      cockpitDraftHref={draftHref}
      onOpen={id => router.push(fileHref(id))}
      onStartFile={() => router.push(newFileHref)}
      onConvert={() => router.push(newFileHref)} />;
  }
  if (!firm.can_start) {
    return <div className={styles.theme + " " + styles.container + " " + styles.content}>
      <h1>Start a funding file</h1>
      <Callout tone="warn">This firm needs an active partner administrator and a signed firm agreement before you can prepare a file here.</Callout>
      <Link href={filesHref}>Open My files</Link>
    </div>;
  }
  if (draftId && !uuid.test(draftId)) {
    return <p className={styles.container} role="alert">This application draft reference is invalid. <Link href={filesHref}>Open My files</Link></p>;
  }

  return <PartnerApplicationWorkspace key={draftId ?? "new"} initialId={draftId} compactSubmittedFile
    startAtBusiness={params.get("step") === "business"} startAtReview={params.get("step") === "review"}
    cockpit={{ firmId: firm.id, firmName: firm.name, filesHref, newFileHref }}
    carriedEin={staged?.ein} carriedFiles={staged?.files}
    onDraftCreated={(id, ein, files) => { handoff.current = { id, ein, files }; }}
    onEinHandled={() => { if (staged) staged.ein = ""; }}
    onStagedFilesChanged={files => { if (staged) staged.files = files; }} />;
}
