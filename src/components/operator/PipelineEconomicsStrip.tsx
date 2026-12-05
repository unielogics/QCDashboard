"use client";

import Link from "next/link";
import {
  derivePipelineEconomics,
  formatUnifiedAmount,
  type PipelineEconomicsRollup,
  type UnifiedFileRow,
} from "@/lib/unifiedOperator";
import { formatFeeMoney } from "@/lib/dealEconomics";

const STAGES = [
  { key: "requested", label: "Requested", sub: "Submitted and collecting documents" },
  { key: "underwriting", label: "In underwriting", sub: "Under review or terms prepared" },
  { key: "approved", label: "Approved", sub: "Approved and preparing to close" },
  { key: "funded", label: "Funded", sub: "Closed and funded files" },
] as const;

export type PipelineEconomicsStripProps = {
  economics?: PipelineEconomicsRollup | null;
  rows?: UnifiedFileRow[];
  loading?: boolean;
  title?: string;
  className?: string;
};

export function PipelineEconomicsStrip({
  economics,
  rows = [],
  loading = false,
  title = "Pipeline value and projected earnings",
  className,
}: PipelineEconomicsStripProps) {
  const values = economics ?? derivePipelineEconomics(rows);
  return (
    <section className={["pipeline-economics", className].filter(Boolean).join(" ")} aria-label={title}>
      <div className="pipeline-economics-head">
        <div>
          <span className="lbl">Deal economics</span>
          <h2>{title}</h2>
        </div>
        <span className="sub">Current working origination and consulting fees. Projections are separate from collected revenue; amounts in other currencies are excluded.</span>
      </div>
      <div className="pipeline-economics-grid">
        {STAGES.map((definition) => {
          const stage = values[definition.key];
          const earnings = formatFeeMoney(stage.projected_earnings, "USD");
          const known = stage.projected_earnings_count ?? 0, unknown = stage.projected_earnings_unknown_count ?? 0, excluded = stage.projected_earnings_excluded_currency_count ?? 0;
          return (
            <Link
              className={`pipeline-economics-card is-${definition.key}`}
              href="/pipeline"
              key={definition.key}
              aria-label={`${definition.label}: ${stage.count} files, ${formatUnifiedAmount(stage.value)} value, ${earnings} projected earnings`}
            >
              <span className="row split">
                <span className="pipeline-economics-label">{definition.label}</span>
                <span className="tag num">{loading ? "…" : stage.count}</span>
              </span>
              <strong className="pipeline-economics-value num">{loading ? "—" : formatUnifiedAmount(stage.value)}</strong>
              <span className="sub">{definition.sub}</span>
              <span className="pipeline-economics-earnings">
                <span><small>Projected earnings</small><b className="num">{loading ? "—" : earnings}</b></span>
                <span title={`${known} known · ${unknown} incomplete · ${excluded} excluded for currency`}><small>Priced files</small><b className="num">{loading ? "—" : `${known} / ${stage.count}`}</b></span>
              </span>
              {unknown || excluded ? <small className="sub">{[unknown ? `${unknown} incomplete` : null, excluded ? `${excluded} other / unconfirmed currency` : null].filter(Boolean).join(" · ")}</small> : null}
            </Link>
          );
        })}
      </div>
    </section>
  );
}
