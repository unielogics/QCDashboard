"use client";

import Link from "next/link";
import { CellChip } from "@/components/ds";
import { UltraFlexProgressSummary } from "@/components/file/UltraFlexProgressBar";
import { screenLabel, statusLabel } from "@/app/admin/working-capital/reviews";
import { deliveryGroup, EMAIL_LABELS, playbookHref, reviewHref, sourceHref, type ApplicationSource, type PlaybookLead, type WorkingCapitalSummary } from "@/lib/pipelineReviews";
import styles from "./PipelineReview.module.css";

export function PublicPage({ source, compact = false }: { source: ApplicationSource; compact?: boolean }) {
  const href = sourceHref(source.public_page);
  if (!href) return compact ? null : <div className="sub">Page not recorded</div>;
  return <div className={styles.source}>
    <span className="sub">{source.public_page_inferred ? "Likely page · inferred" : "Public page"}</span>
    <a className="linky" href={href} target="_blank" rel="noopener noreferrer" onClick={event => event.stopPropagation()}
      onPointerDown={event => event.stopPropagation()} title={href}>{source.public_page}</a>
  </div>;
}

export function AlertDelivery({ alert, compact }: { alert: PlaybookLead | WorkingCapitalSummary; compact?: boolean }) {
  const state = alert.email_status;
  if (!state) return null;
  const group = deliveryGroup(state);
  if (compact && group !== "attention") return null;
  return <span className={group === "attention" ? styles.problem : "sub"}>
    {EMAIL_LABELS[state] ?? "Check email delivery"}
    {alert.emailed_at && group === "sent" && <time dateTime={alert.emailed_at}> · {new Date(alert.emailed_at).toLocaleString()}</time>}
  </span>;
}

export function ReviewBadges({ source, intakeId, name, showDelivery, compact = false }: {
  source: ApplicationSource; intakeId?: string | null; name: string; showDelivery: boolean; compact?: boolean;
}) {
  const { working_capital_review: review, playbook_lead: lead } = source;
  const href = playbookHref(intakeId);
  return <>
    <UltraFlexProgressSummary source={source} />
    {lead && <div className={styles.review} onClick={event => event.stopPropagation()} onPointerDown={event => event.stopPropagation()}>
      {href ? <Link className="linky" href={href} prefetch={false} scroll={false}
        aria-label={`Review Funding Playbook for ${name}`}>Review Funding Playbook</Link> : <span>Funding Playbook</span>}
      <CellChip tone={lead.acknowledged_at ? "ok" : "warn"}>{lead.acknowledged_at ? "Reviewed" : "Awaiting review"}</CellChip>
      <span className="sub">{lead.stage === "completed" ? "Completed" : "Signup"} · <time dateTime={lead.received_at}>{new Date(lead.received_at).toLocaleDateString()}</time></span>
      {showDelivery && <AlertDelivery alert={lead} compact={compact} />}
    </div>}
    {review && <WorkingCapitalBadge {...{ review, name, showDelivery, compact }} />}
  </>;
}

function WorkingCapitalBadge({ review, name, showDelivery, compact }: {
  review: WorkingCapitalSummary; name: string; showDelivery: boolean; compact: boolean;
}) {
  const href = reviewHref(review.id);
  const received = new Date(review.received_at);
  const label = statusLabel(review.status);
  return <div className={styles.review} onClick={event => event.stopPropagation()} onPointerDown={event => event.stopPropagation()}>
    {href ? <Link className="linky" href={href} prefetch={false} scroll={false}
      aria-label={`Review working capital for ${name} · ${label}`}>Review working capital</Link> : <span>Working capital</span>}
    <CellChip tone={review.status === "received" || review.status === "needs_information" ? "warn" : review.status === "ready_for_underwriting" ? "ok" : "mut"}>{label}</CellChip>
    {!compact && <span className="sub">{screenLabel(review.screening)}{Number.isFinite(+received) && <> · Received <time dateTime={review.received_at}>{received.toLocaleDateString()}</time></>}</span>}
    {showDelivery && <AlertDelivery alert={review} compact={compact} />}
  </div>;
}
