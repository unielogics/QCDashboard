"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { ActionIcon } from "@/components/ds/ActionIcon";
import { useCopied } from "@/components/file/ContactActions";
import { partnerPreviewHref, type PartnerPreviewAccount, type PartnerPreviewPanel } from "@/lib/partnerPreview";
import { PartnerFilesView, type PartnerFileFilter, type PartnerFileStatus } from "../PartnerFilesView";
import { PartnerPortalMasthead } from "../PartnerPortalMasthead";
import styles from "../PartnerPortal.module.css";

const accounts = {
  cpa: { portal: "Accountant portal", firm: "Whitfield & Lane CPAs" },
  broker: { portal: "Broker portal", firm: "Whitfield & Lane Brokers" },
};

const files = [
  { id: "FF-2417", business: "Harborline Supply Co., LLC", ein: "00-0006789", created: "Dec 11, 2026", documents: "6 of 6", status: "with_lender" },
  { id: "FF-2409", business: "Northgate Auto Group, Inc.", ein: "00-0004417", created: "Dec 9, 2026", documents: "6 of 6", status: "with_lender" },
  { id: "FF-2398", business: "Cedar & Pine Landscaping LLC", ein: "00-0002086", created: "Dec 4, 2026", documents: "6 of 6", status: "approved" },
  { id: "FF-2394", business: "Westfield Dental Partners PLLC", ein: "00-0009153", created: "Dec 2, 2026", documents: "5 of 6", status: "needs_info" },
  { id: "FF-2371", business: "Lakeshore Fabrication, Inc.", ein: "00-0007740", created: "Nov 24, 2026", documents: "6 of 6", status: "funded" },
  { id: "FF-2362", business: "Brightpath Logistics LLC", ein: "00-0003398", created: "Nov 19, 2026", documents: "6 of 6", status: "declined" },
  { id: "FF-2358", business: "Ridgeway Bakery Co.", ein: "00-0005521", created: "Nov 17, 2026", documents: "3 of 6", status: "draft" },
  { id: "FF-2350", business: "Summit Roofing Group, LLC", ein: "00-0001264", created: "Nov 12, 2026", documents: "6 of 6", status: "funded" },
] as const;

function PreviewEin({ value, business }: { value: string; business: string }) {
  const [state, copy] = useCopied();
  const copied = state === "copied";

  return (
    <>
      <div className={styles.einCell}>
        <span>{value}</span>
        <ActionIcon
          className={styles.copyEin}
          icon={copied ? "check" : "copy"}
          size={12}
          label={`${copied ? "EIN copied" : "Copy EIN"} for ${business}`}
          tone={copied ? "ok" : undefined}
          onClick={() => void copy(value)}
        />
      </div>
      {copied ? <span className="sr-only" role="status">EIN copied.</span> : null}
      {state === "failed" ? <span className={styles.copyError} role="alert">Could not copy. Select the EIN and copy it.</span> : null}
    </>
  );
}

const decidedStatuses: readonly PartnerFileStatus[] = ["approved", "funded", "declined"];

function MyFiles({ newFileHref }: { newFileHref: string }) {
  const [status, setStatus] = useState<PartnerFileFilter>("all");
  const [query, setQuery] = useState("");
  const search = query.trim().toLowerCase();
  const all = files.filter(({ id, business }) => id.toLowerCase().includes(search) || business.toLowerCase().includes(search));
  const groups = {
    all,
    draft: all.filter(file => file.status === "draft"),
    with_lender: all.filter(file => file.status === "with_lender"),
    needs_info: all.filter(file => file.status === "needs_info"),
    decided: all.filter(file => decidedStatuses.includes(file.status)),
  };
  return (
    <PartnerFilesView
      newFileHref={newFileHref}
      query={query}
      status={status}
      onQuery={setQuery}
      onStatus={setStatus}
      counts={{ all: all.length, draft: groups.draft.length, with_lender: groups.with_lender.length, needs_info: groups.needs_info.length, decided: groups.decided.length }}
      rows={groups[status].map(row => ({
        ...row,
        reference: row.id,
        ein: <PreviewEin value={row.ein} business={row.business} />,
      }))}
    />
  );
}

export function PartnerPortalPreview({
  account,
  panel,
  children,
}: {
  account: PartnerPreviewAccount;
  panel: PartnerPreviewPanel;
  children?: ReactNode;
}) {
  const base = partnerPreviewHref(account);
  return (
    <div className={styles.theme + " " + styles.preview}>
      <div className={styles.previewStrip}>
        <div className={styles.container + " " + styles.previewBar}>
          <span>Admin preview · Sample data</span>
          <Link href="/">Return to admin</Link>
        </div>
      </div>
      <PartnerPortalMasthead
        {...accounts[account]}
        filesHref={base + "&panel=files"}
        paymentsHref={base + "&panel=payments"}
        current={panel === "new" ? null : panel}
      />
      <main className={styles.container + " " + styles.content}>
        {panel === "files" ? <MyFiles newFileHref={base + "&panel=new"} /> : children}
      </main>
    </div>
  );
}
