"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { ActionIcon } from "@/components/ds/ActionIcon";
import { useCopied } from "@/components/file/ContactActions";
import { Icon } from "@/components/design-system/Icon";
import { QCMark } from "@/components/QCMark";
import { partnerPreviewHref, type PartnerPreviewAccount, type PartnerPreviewPanel } from "@/lib/partnerPreview";
import styles from "./PartnerPortalPreview.module.css";

const accounts = {
  cpa: { portal: "Accountant portal", firm: "Whitfield & Lane CPAs" },
  broker: { portal: "Broker portal", firm: "Whitfield & Lane Brokers" },
};

const destinations = [
  { panel: "new", label: "New file" },
  { panel: "files", label: "My files" },
  { panel: "payments", label: "My payments" },
] as const;

const files = [
  { id: "FF-2417", business: "Harborline Supply Co., LLC", ein: "00-0006789", created: "Dec 11, 2026", documents: "6 of 6", status: "With bank" },
  { id: "FF-2409", business: "Northgate Auto Group, Inc.", ein: "00-0004417", created: "Dec 9, 2026", documents: "6 of 6", status: "With bank" },
  { id: "FF-2398", business: "Cedar & Pine Landscaping LLC", ein: "00-0002086", created: "Dec 4, 2026", documents: "6 of 6", status: "Approved" },
  { id: "FF-2394", business: "Westfield Dental Partners PLLC", ein: "00-0009153", created: "Dec 2, 2026", documents: "5 of 6", status: "Needs info" },
  { id: "FF-2371", business: "Lakeshore Fabrication, Inc.", ein: "00-0007740", created: "Nov 24, 2026", documents: "6 of 6", status: "Funded" },
  { id: "FF-2362", business: "Brightpath Logistics LLC", ein: "00-0003398", created: "Nov 19, 2026", documents: "6 of 6", status: "Declined" },
  { id: "FF-2358", business: "Ridgeway Bakery Co.", ein: "00-0005521", created: "Nov 17, 2026", documents: "3 of 6", status: "Draft" },
  { id: "FF-2350", business: "Summit Roofing Group, LLC", ein: "00-0001264", created: "Nov 12, 2026", documents: "6 of 6", status: "Funded" },
] as const;

type FileStatus = typeof files[number]["status"];

const statusTone: Record<FileStatus, string> = {
  Draft: styles.neutral,
  "With bank": styles.accent,
  "Needs info": styles.warning,
  Approved: styles.success,
  Funded: styles.success,
  Declined: styles.danger,
};

const filters: ReadonlyArray<{ label: string; statuses: readonly FileStatus[] }> = [
  { label: "All", statuses: [] },
  { label: "Draft", statuses: ["Draft"] },
  { label: "With bank", statuses: ["With bank"] },
  { label: "Needs info", statuses: ["Needs info"] },
  { label: "Decided", statuses: ["Approved", "Funded", "Declined"] },
];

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

function MyFiles({ newFileHref }: { newFileHref: string }) {
  const [filter, setFilter] = useState("All");
  const [query, setQuery] = useState("");
  const search = query.trim().toLowerCase();
  const groups = filters.map(({ label, statuses }) => ({
    label,
    rows: files.filter(({ status }) => !statuses.length || statuses.includes(status)),
  }));
  const rows = groups.find(({ label }) => label === filter)?.rows.filter(({ id, business }) =>
    id.toLowerCase().includes(search) || business.toLowerCase().includes(search),
  );

  return (
    <>
      <div className={styles.heading}>
        <div>
          <span className={styles.kicker}>Funding files</span>
          <h1>My files</h1>
        </div>
        <Link className={styles.primary} href={newFileHref}>
          <Icon name="plus" size={16} aria-hidden="true" />
          New file
        </Link>
      </div>

      <div className={styles.filters}>
        <div className={styles.segments} role="radiogroup" aria-label="Filter files">
          {groups.map(group => (
            <label className={styles.segment} key={group.label}>
              <input
                type="radio"
                name="preview-file-filter"
                checked={group.label === filter}
                onChange={() => setFilter(group.label)}
              />
              {group.label} <span className={styles.number}>{group.rows.length}</span>
            </label>
          ))}
        </div>
        <input
          className={styles.search}
          type="search"
          aria-label="Search files"
          placeholder="Search business or file ID"
          value={query}
          onChange={event => setQuery(event.target.value)}
        />
      </div>

      <div className={styles.card}>
        <div className={styles.tableScroll} tabIndex={0} role="region" aria-label="Funding files table">
          <table className={styles.table}>
            <colgroup>
              <col className={styles.fileColumn} />
              <col />
              <col className={styles.einColumn} />
              <col className={styles.dateColumn} />
              <col className={styles.documentsColumn} />
              <col className={styles.statusColumn} />
            </colgroup>
            <thead>
              <tr>
                {["File", "Business", "EIN", "Created", "Documents", "Status"].map(label => (
                  <th key={label} scope="col">{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows?.map(row => (
                <tr key={row.id}>
                  <td className={styles.identifier}>{row.id}</td>
                  <td className={styles.business}>{row.business}</td>
                  <td className={styles.identifier}><PreviewEin value={row.ein} business={row.business} /></td>
                  <td>{row.created}</td>
                  <td>{row.documents}</td>
                  <td><span className={styles.tag + " " + statusTone[row.status]}>{row.status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!rows?.length && <p className={styles.empty} role="status">No files match. Clear the search or pick another filter.</p>}
      </div>
    </>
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
  const { firm, portal } = accounts[account];
  const base = partnerPreviewHref(account);
  const newFile = base + "&panel=new";

  return (
    <div className={styles.preview}>
      <div className={styles.previewStrip}>
        <div className={styles.container + " " + styles.previewBar}>
          <span>Admin preview · Sample data</span>
          <Link href="/">Return to admin</Link>
        </div>
      </div>
      <header className={styles.masthead}>
        <div className={styles.container + " " + styles.navigation}>
          <Link className={styles.brand} href={newFile}>
            <span className={styles.brandIdentity}>
              <span aria-hidden="true"><QCMark size={34} /></span>
              Qualified Commercial
            </span>
            <span className={styles.tag + " " + styles.neutral}>{portal}</span>
          </Link>
          <nav className={styles.links} aria-label="Primary">
            {destinations.map(item => (
              <Link
                aria-current={item.panel === panel ? "page" : undefined}
                href={base + "&panel=" + item.panel}
                key={item.panel}
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <span className={styles.firm}>{firm}</span>
        </div>
      </header>
      <main className={styles.container + " " + styles.content}>
        {panel === "files" ? <MyFiles newFileHref={newFile} /> : children}
      </main>
    </div>
  );
}
