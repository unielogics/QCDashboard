"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/design-system/Icon";
import type { ReportFinding, Result } from "./middeskFindingCopy";
import type { MiddeskProduct, MiddeskProductionDetails, MiddeskProductionUcc } from "@/lib/middeskProduction";
import { MiddeskFindings, summarizeFindings } from "./MiddeskFindings";
import styles from "./MiddeskReportCockpit.module.css";

type Props = {
  findings: ReportFinding[];
  details?: MiddeskProductionDetails | null;
  products?: MiddeskProduct[];
  ucc?: MiddeskProductionUcc | null;
  searches?: ReactNode;
  filings?: ReactNode;
  evidence?: ReactNode;
  orders?: ReactNode;
  preview?: ReactNode;
  synthetic?: boolean;
};

const index = [
  ["overview", "Overview", "pipeline"],
  ["findings", "Findings", "shieldChk"],
  ["searches", "Search results", "search"],
  ["ucc", "UCC filings", "docCheck"],
  ["evidence", "Business details", "building"],
  ["orders", "Additional searches", "plus"],
  ["report", "Full report", "doc"],
] as const;
type Section = typeof index[number][0];
type Jump = (section: Section, selector?: string) => void;
const outcomes: [Result, string][] = [
  ["flagged", "Flagged"], ["review", "Needs review"], ["passed", "Passed"], ["unassessed", "Not assessed"],
];

type Summary = ReturnType<typeof summarizeFindings>;

function Overview({ summary, details, synthetic, jump }: Pick<Props, "details" | "synthetic"> & { summary: Summary; jump: Jump }) {
  const { counts, attention, total } = summary;
  const formation = details?.formation;
  const type = formation?.entity_type;
  const identity = [type && /^(llc|llp|lp|pllc)$/i.test(type) ? type.toUpperCase() : type, formation?.state, formation?.date && `Formed ${formation.date}`].filter(Boolean);
  let offset = 0;
  return <div className={styles.overview}>
    <div className={styles.company}>
      <div className={styles.eyebrow}><Icon name="shield" size={15} />{synthetic ? "Sandbox" : "Middesk"} · Verification overview</div>
      <h3>{details?.name || (synthetic ? "Synthetic business" : "Business verification")}</h3>
      {identity.length > 0 && <p>{identity.join(" · ")}</p>}
      {attention.length > 0 && <div className={styles.alerts}>
        {attention.slice(0, 4).map(({ title, index: position, result }) =>
          <button type="button" key={position} data-outcome={result}
            onClick={() => jump("findings", `[data-finding-index="${position}"]`)}>
            <Icon name={result === "flagged" ? "alert" : "search"} size={14} />
            <span>{title}</span><Icon name="chevR" size={13} />
          </button>)}
        {attention.length > 4 && <button type="button" onClick={() => jump("findings", `[data-finding-index="${attention[4].index}"]`)}>+{attention.length - 4} more</button>}
      </div>}
    </div>
    {total > 0 ? <div className={styles.distribution}>
      <div className={styles.donut} aria-hidden="true">
        <svg viewBox="0 0 100 100" fill="none" strokeWidth="8" stroke="currentColor">
          {outcomes.map(([key]) => {
            const share = 100 * counts[key] / total;
            const start = offset;
            offset += share;
            const gap = share === 100 ? 0 : Math.min(.85, share / 4);
            return share > 0 && <circle key={key} data-outcome={key} cx="50" cy="50" r="45" pathLength="100"
              strokeDasharray={`${share - gap} ${100 - share + gap}`} strokeDashoffset={-start} />;
          })}
        </svg>
        <span><b>{total}</b>{total === 1 ? "Check" : "Checks"}</span>
      </div>
      <dl className={styles.legend} aria-label="Finding result counts">
        {outcomes.map(([key, label]) => <div key={key} data-outcome={key}>
          <dt><button type="button" disabled={counts[key] === 0} onClick={() => jump("findings", `[data-report-section="checks-${key}"]`)}
            aria-label={`Jump to ${label.toLowerCase()} checks`}>{label}</button></dt>
          <dd>{counts[key]}</dd>
        </div>)}
      </dl>
    </div> : <p className={styles.noChecks}>No verification checks returned</p>}
  </div>;
}

const riskTypes = [
  ["ucc_liens", "UCC filings", "doc"],
  ["tax_liens", "Tax liens", "building"],
  ["litigations", "Litigation", "note"],
  ["bankruptcies", "Bankruptcies", "vault"],
] as const;

function SearchIndicators({ products = [], ucc, filings, jump }: Pick<Props, "products" | "ucc" | "filings"> & { jump: Jump }) {
  const metrics = riskTypes.map(([key, label, icon]) => {
    const order = products.find(item => item.product === key);
    const isUcc = key === "ucc_liens";
    const filingSearch = isUcc && ucc?.status !== "not_ordered" ? ucc : null;
    const status = filingSearch?.status ?? order?.status;
    if (!status || status === "not_ordered") return null;
    // Unknown and partial responses must never look like a clean search.
    const count = filingSearch ? filingSearch.filing_count : order?.count;
    const shown = filingSearch?.filings.length ?? order?.records.length ?? 0;
    const inconsistent = count != null && count < shown;
    const complete = status === "complete" && count != null && !inconsistent;
    const value = complete ? count : ({
      pending: "Pending", submitting: "Sending", failed: "Failed", submission_unconfirmed: "Unconfirmed",
      unavailable: "Unavailable", complete: inconsistent ? "Check count" : "No count",
    })[status];
    return <button type="button" key={key} className={styles.metric}
      data-state={complete ? (count > 0 ? "found" : "none") : "unknown"}
      onClick={() => isUcc && filings ? jump("ucc") : jump("searches", `[data-report-section="${key}"]`)}>
      <span className={styles.metricIcon}><Icon name={icon} size={18} /></span>
      <span>{label}<strong>{value}</strong></span>
      <Icon name="chevR" size={15} />
    </button>;
  });
  return metrics.some(Boolean) ? <div className={styles.metrics}>{metrics}</div> : null;
}

const evidenceLabels = [
  ["names", "Business names"], ["addresses", "Addresses"], ["registrations", "State registrations"],
  ["people", "People"], ["connections", "Business connections"],
] as const;
const searchLabels = [["web_analysis", "Web analysis"], ["industry_classification", "Industry classification"], ...riskTypes] as const;

// Native select keeps even very long reports navigable with a mobile picker.
function DetailIndex({ summary, products, details, filings, jump }: Pick<Props, "products" | "details" | "filings"> &
  { summary: Summary; jump: Jump }) {
  const groups = [
    { section: "findings", title: "Findings", items: summary.groups.map(group => [`checks-${group.key}`, group.label]) },
    { section: "findings", title: "Check topics", items: summary.topics.map(topic => [`topic-${topic.key}`, `${topic.label} · first check`]) },
    { section: "searches", title: "Search results", items: searchLabels.filter(([key]) =>
      !(key === "ucc_liens" && filings) && products?.some(order => order.product === key && order.status !== "not_ordered")) },
    { section: "evidence", title: "Business details", items: evidenceLabels.filter(([key]) => details?.[key]?.length) },
  ] as const;
  if (!groups.some(group => group.items.length)) return null;
  return <label className={styles.picker} title="Jump to detail">
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M4 6h.1M4 12h.1M4 18h.1M9 6h11M9 12h11M9 18h11" />
    </svg>
    <span>Jump to detail</span>
    <Icon name="chevD" size={14} aria-hidden="true" />
    <select value="" aria-label="Jump to detail" onChange={event => {
      const key = event.target.value;
      const group = groups.find(group => group.items.some(([target]) => target === key));
      if (group) jump(group.section, key.startsWith("topic-")
        ? `[data-report-topic="${key.slice(6)}"]` : `[data-report-section="${key}"]`);
    }}>
      <option value="" disabled>Jump to detail</option>
      {groups.map(group => group.items.length > 0 && <optgroup key={group.title} label={group.title}>
        {group.items.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </optgroup>)}
    </select>
  </label>;
}

export function MiddeskReportCockpit(props: Props) {
  const { findings, searches, filings, evidence, orders, preview } = props;
  const root = useRef<HTMLDivElement>(null);
  const nav = useRef<HTMLElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const jumpPosition = useRef<{ block: HTMLElement; top: number } | null>(null);
  const [active, setActive] = useState<Section>("overview");
  const id = useId();

  function jump(section: Section, selector?: string) {
    const block = root.current?.querySelector<HTMLElement>(`[data-cockpit-section="${section}"]`);
    if (!block) return;
    const target = (selector && block.querySelector<HTMLElement>(selector)) || block;
    const disclosure = section === "report" ? block.querySelector("details") : target.closest("details");
    if (disclosure) disclosure.open = true;
    setActive(section);
    target.tabIndex = -1;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "start", inline: "nearest", behavior: "instant" });
    // Short final sections cannot always scroll to the top. Keep the clicked
    // destination selected until the report moves, including during rail swipes.
    jumpPosition.current = { block, top: block.getBoundingClientRect().top };
  }

  const summary = summarizeFindings(findings, props.details);
  const content: Record<Section, ReactNode> = {
    overview: <>
      <Overview {...props} summary={summary} jump={jump} />
      <SearchIndicators {...props} jump={jump} />
    </>,
    findings: <MiddeskFindings {...summary} showEvidence={section => jump("evidence", `[data-report-section="${section}"]`)} />,
    searches, ucc: filings, evidence, orders, report: preview,
  };
  const sections = index.filter(([key]) => content[key]);

  useEffect(() => {
    const container = root.current!;
    const rail = nav.current!;
    let frame = 0;
    function measure() {
      frame = 0;
      // The file workspace scrolls inside the page. Use the pinned rail as the
      // reading line so both that workspace and the standalone view work.
      const position = jumpPosition.current;
      if (position?.block.isConnected && Math.abs(position.block.getBoundingClientRect().top - position.top) < 1) return;
      jumpPosition.current = null;
      const line = rail.getBoundingClientRect().top + parseFloat(getComputedStyle(container).getPropertyValue("--rail-height")) + 20;
      let current: Section = "overview";
      for (const block of container.querySelectorAll<HTMLElement>("[data-cockpit-section]")) {
        if (block.getBoundingClientRect().top > line) break;
        current = block.dataset.cockpitSection as Section;
      }
      setActive(current);
    }
    const schedule = () => { if (!frame) frame = requestAnimationFrame(measure); };
    const observer = new ResizeObserver(schedule);
    observer.observe(container);
    document.addEventListener("scroll", schedule, true);
    window.addEventListener("resize", schedule);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      document.removeEventListener("scroll", schedule, true);
      window.removeEventListener("resize", schedule);
    };
  }, []);

  useEffect(() => {
    const rail = strip.current!;
    const selected = rail.querySelector<HTMLElement>('[aria-current="location"]');
    if (selected && rail.scrollWidth > rail.clientWidth) {
      rail.scrollLeft = selected.offsetLeft - (rail.clientWidth - selected.offsetWidth) / 2;
    }
  }, [active]);

  return <div className={styles.cockpit}>
    <div ref={root} className={styles.layout}>
      <nav ref={nav} className={styles.nav} aria-label="Report sections">
        <div>Report sections</div>
        <div ref={strip} className={styles.strip}>
          {sections.map(([key, label, icon]) => <button key={key} type="button"
            aria-current={active === key ? "location" : undefined} aria-controls={id + key}
            aria-label={label} onClick={() => jump(key)}>
            <Icon name={icon} size={17} aria-hidden="true" />{label}
          </button>)}
        </div>
        <DetailIndex {...props} summary={summary} jump={jump} />
      </nav>
      <div className={styles.content}>
        {sections.map(([key]) => <div key={key} id={id + key} tabIndex={-1} data-cockpit-section={key}>
          {content[key]}
        </div>)}
      </div>
    </div>
  </div>;
}
