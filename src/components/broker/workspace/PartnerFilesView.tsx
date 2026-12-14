"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Icon } from "@/components/design-system/Icon";
import styles from "./PartnerPortal.module.css";

export const partnerFileFilters = [
  { key: "all", label: "All" },
  { key: "draft", label: "Draft" },
  { key: "with_lender", label: "With bank" },
  { key: "needs_info", label: "Needs info" },
  { key: "decided", label: "Decided" },
] as const;

export type PartnerFileFilter = typeof partnerFileFilters[number]["key"];
export type PartnerFileCounts = Record<PartnerFileFilter, number>;

const statusLabels = {
  draft: { label: "Draft", tone: styles.neutral },
  in_review: { label: "In review", tone: styles.neutral },
  with_lender: { label: "With bank", tone: styles.accent },
  needs_info: { label: "Needs info", tone: styles.warning },
  approved: { label: "Approved", tone: styles.success },
  funded: { label: "Funded", tone: styles.success },
  declined: { label: "Declined", tone: styles.danger },
  closed: { label: "Closed", tone: styles.neutral },
};

export type PartnerFileStatus = keyof typeof statusLabels;

export function PartnerFileStatusPill({ status }: { status: PartnerFileStatus }) {
  const item = statusLabels[status];
  return <span className={styles.tag + " " + item.tone}>{item.label}</span>;
}

export const partnerFileButtonId = (id: string) => "partner-file-open-" + id;

export type PartnerFileViewRow = {
  id: string;
  reference: string;
  business: ReactNode;
  ein: ReactNode;
  created: string;
  documents: string;
  status: PartnerFileStatus;
  onOpen?: () => void;
};

export function PartnerFilesView({
  newFileHref,
  status,
  query,
  onStatus,
  onQuery,
  rows,
  counts,
  actions,
  footer,
  feedback,
}: {
  newFileHref?: string;
  status: PartnerFileFilter;
  query: string;
  onStatus: (value: PartnerFileFilter) => void;
  onQuery: (value: string) => void;
  rows: readonly PartnerFileViewRow[];
  counts?: PartnerFileCounts;
  actions?: ReactNode;
  footer?: ReactNode;
  feedback?: ReactNode;
}) {
  return (
    <>
      <div className={styles.heading}>
        <div>
          <span className={styles.kicker}>Funding files</span>
          <h1 id="partner-files-heading" tabIndex={-1}>My files</h1>
        </div>
        {(actions || newFileHref) && <div className={styles.headingActions}>
          {actions}
          {newFileHref && <Link className={styles.primary} href={newFileHref}>
            <Icon name="plus" size={16} aria-hidden="true" />
            New file
          </Link>}
        </div>}
      </div>
      <div className={styles.filters}>
        <div className={styles.segments} role="radiogroup" aria-label="Filter files">
          {partnerFileFilters.map(filter => (
            <label className={styles.segment} key={filter.key}>
              <input
                type="radio"
                name="partner-file-filter"
                checked={filter.key === status}
                onChange={() => onStatus(filter.key)}
              />
              {filter.label} {counts && <span className={styles.number}>{counts[filter.key]}</span>}
            </label>
          ))}
        </div>
        <input
          className={styles.search}
          type="search"
          aria-label="Search files"
          placeholder="Search business or file ID"
          value={query}
          onChange={event => onQuery(event.target.value)}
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
              {rows.map(row => (
                  <tr key={row.id} className={row.onOpen ? styles.openFileRow : undefined}
                    onClick={row.onOpen ? event => {
                      if (!(event.target instanceof Element) || event.target.closest("a, button, input, [data-private]")) return;
                      row.onOpen?.();
                    } : undefined}>
                    <td className={styles.identifier}>{row.reference}</td>
                    <td className={styles.business}>{row.business}</td>
                    <td className={styles.identifier}>{row.ein}</td>
                    <td>{row.created}</td>
                    <td>{row.documents}</td>
                    <td><PartnerFileStatusPill status={row.status} /></td>
                  </tr>
              ))}
            </tbody>
          </table>
        </div>
        {feedback ?? (!rows.length && <p className={styles.empty} role="status">No files match. Clear the search or pick another filter.</p>)}
      </div>
      {footer && <div className={styles.listFooter}>{footer}</div>}
    </>
  );
}
