"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { linePath, niceTicks, type CockpitAccount, type CockpitMonth } from "@/lib/financialCockpit";
import { buildStatementTrend } from "@/lib/statementTrends";
import styles from "./MonthlyStatementChart.module.css";

const BALANCES = [
  { key: "average", field: "averageBalance", label: "Reported average balance", short: "Average", color: "var(--fc-series-2, #b7791f)", dash: undefined },
  { key: "beginning", field: "beginningBalance", label: "Beginning balance", short: "Beginning", color: "var(--muted)", dash: "3 4" },
  { key: "ending", field: "endingBalance", label: "Ending balance", short: "Ending", color: "var(--ink)", dash: "8 3" },
] as const;
type BalanceKey = typeof BALANCES[number]["key"];
const finite = (value: number | null | undefined): value is number => value != null && Number.isFinite(value);
const monthLabel = (month: string, label: string, year: boolean) => /^\d{4}-\d{2}$/.test(month)
  ? new Intl.DateTimeFormat("en-US", { month: "short", ...(year ? { year: "2-digit" } : {}), timeZone: "UTC" }).format(new Date(`${month}-15T00:00:00Z`)) : label;

function scale(values: Array<number | null>, top: number, bottom: number) {
  const known = values.filter(finite);
  const ticks = niceTicks(Math.min(0, ...known), Math.max(0, ...known));
  const lo = ticks[0], hi = ticks.at(-1) === lo ? lo + 1 : ticks.at(-1)!;
  return { ticks, y: (value: number) => bottom - (value - lo) / (hi - lo) * (bottom - top) };
}

/** Statement flows and reported balances share months, with independent, labelled axes. */
export function MonthlyStatementChart({ months, accounts, currency = null, maxMonths = 12, showTable = true, compact = false, activity = "gross" }: {
  months: CockpitMonth[]; accounts?: CockpitAccount[]; currency?: string | null;
  maxMonths?: number; showTable?: boolean; compact?: boolean; activity?: "gross" | "net";
}) {
  const model = useMemo(() => buildStatementTrend(months, { accounts, maxMonths, currency }), [months, accounts, maxMonths, currency]);
  const root = useRef<HTMLDivElement>(null), hits = useRef<Array<SVGRectElement | null>>([]);
  const [width, setWidth] = useState(640), [active, setActive] = useState<number | null>(null);
  const [visible, setVisible] = useState<Record<BalanceKey, boolean>>({ average: true, beginning: true, ending: true });
  const id = useId();
  useEffect(() => {
    const node = root.current;
    if (!node) return;
    const measure = () => { const next = node.getBoundingClientRect().width; if (next > 0) setWidth(Math.max(220, Math.min(1100, next))); };
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(node);
    return () => observer?.disconnect();
  }, []);
  // A changed account/month selection must never leave an unrelated tooltip open.
  useEffect(() => { setActive(null); }, [months, accounts]);
  const format = (value: number | null | undefined, abbreviated = false) => {
    if (!finite(value)) return "—";
    const options: Intl.NumberFormatOptions = { maximumFractionDigits: abbreviated ? 1 : 2, ...(abbreviated ? { notation: "compact" } : {}) };
    if (currency && /^[A-Z]{3}$/.test(currency)) Object.assign(options, { style: "currency", currency });
    return new Intl.NumberFormat("en-US", options).format(value);
  };
  const rows = model.rows;
  const height = compact ? 235 : 270, top = 29, bottom = height - 35;
  const left = width < 420 ? 39 : 53, right = width - left;
  const band = (right - left) / Math.max(1, rows.length), center = (i: number) => left + band * (i + 0.5);
  const flowKeys = activity === "net" ? ["net"] as const : ["deposits", "withdrawals"] as const;
  const flow = scale(rows.flatMap(row => flowKeys.map(key => row[key])), top, bottom);
  // Keep a stable balance scale while toggling a line, so visual changes do not imply new values.
  const balance = scale(rows.flatMap(row => [row.beginningBalance, row.averageBalance, row.endingBalance]), top, bottom);
  const hasBalance = rows.some(row => BALANCES.some(series => finite(row[series.field])));
  const hasActivity = rows.some(row => flowKeys.some(key => finite(row[key])));
  const multipleYears = new Set(rows.map(row => row.month.slice(0, 4))).size > 1;
  const labelStep = Math.max(1, Math.ceil((multipleYears ? 46 : 30) / band));
  const selected = active == null ? null : rows[active];
  const valueRows = (row: typeof rows[number]) => [
    ["Deposits", row.deposits], ["Withdrawals", row.withdrawals], ["Net movement", row.net],
    ...BALANCES.map(series => [series.label, row[series.field]] as const),
  ] as const;
  return <div ref={root} className={styles.root} data-statement-trends>
    {rows.length && (hasActivity || hasBalance) ? <>
      <div className={styles.legend} aria-label="Statement chart legend">
        {activity === "net" ? <><span><i className={styles.depositKey} />Cash kept</span><span><i className={styles.shortfallKey} />Cash shortfall</span></> : <><span><i className={styles.depositKey} />Deposits</span><span><i className={styles.withdrawalKey} />Withdrawals</span></>}
        {BALANCES.map(series => <button key={series.key} type="button" aria-label={series.label} aria-pressed={visible[series.key]} title={`${visible[series.key] ? "Hide" : "Show"} ${series.label.toLowerCase()}`} onClick={() => setVisible(previous => ({ ...previous, [series.key]: !previous[series.key] }))}><svg width="20" height="10" aria-hidden="true"><line x1="0" x2="20" y1="5" y2="5" stroke={series.color} strokeWidth="2" strokeDasharray={series.dash} /></svg>{series.short}</button>)}
      </div>
      <div className={styles.plot}>
        <svg className={styles.chart} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={activity === "net" ? "Monthly net cash movement and balance trends" : "Monthly statement activity and balance trends"} aria-describedby={`${id}-note`}>
          <text className={styles.axisTitle} x={left} y="13">Activity</text>
          <text className={styles.axisTitle} x={right} y="13" textAnchor="end">Balances</text>
          {flow.ticks.map(tick => <g key={tick}><line className={styles.grid} x1={left} x2={right} y1={flow.y(tick)} y2={flow.y(tick)} /><text className={styles.tick} x={left - 7} y={flow.y(tick) + 3} textAnchor="end">{format(tick, true)}</text></g>)}
          {hasBalance ? balance.ticks.map(tick => <text key={tick} className={styles.tick} x={right + 7} y={balance.y(tick) + 3}>{format(tick, true)}</text>) : null}
          {rows.map((row, index) => <g key={row.month} opacity={row.accepted ? 1 : 0.5}>
            {flowKeys.map((key, at) => {
              const value = row[key];
              if (!finite(value)) return null;
              const barWidth = Math.max(1, Math.min(activity === "net" ? 38 : 28, band * (activity === "net" ? 0.6 : 0.32))), x = activity === "net" ? center(index) - barWidth / 2 : center(index) + (at === 0 ? -barWidth - 1 : 1);
              return <rect key={key} data-series={key} data-value={value} x={x} y={Math.min(flow.y(0), flow.y(value)) - (value === 0 ? 0.5 : 0)} width={barWidth} height={value === 0 ? 1 : Math.abs(flow.y(value) - flow.y(0))} rx="2" className={key === "net" ? value < 0 ? styles.shortfall : styles.deposit : key === "deposits" ? styles.deposit : styles.withdrawal} />;
            })}
            {((rows.length - 1 - index) % labelStep === 0) ? <text className={styles.month} x={center(index)} y={height - 11} textAnchor="middle">{monthLabel(row.month, row.label, multipleYears)}</text> : null}
          </g>)}
          {active != null ? <rect className={styles.crosshair} x={center(active) - band / 2} width={band} y={top} height={bottom - top} /> : null}
          {BALANCES.filter(series => visible[series.key]).map(series => {
            const points = rows.map((row, index) => finite(row[series.field]) ? { x: center(index), y: balance.y(row[series.field]!) } : null);
            const segments = points.flatMap((point, index) => rows[index].breakBefore ? [null, point] : [point]);
            return <g key={series.key}><path data-series={series.key} d={linePath(segments)} fill="none" stroke={series.color} strokeWidth={series.key === "average" ? 2.5 : 1.8} strokeDasharray={series.dash} />{points.map((point, index) => point ? <circle key={rows[index].month} data-series={`${series.key}-point`} data-value={rows[index][series.field]!} cx={point.x} cy={point.y} r={active === index ? 4 : 2.8} fill={series.color} stroke="var(--surface)" strokeWidth="1.5" opacity={rows[index].accepted ? 1 : 0.5} /> : null)}</g>;
          })}
          {rows.map((row, index) => <rect ref={node => { hits.current[index] = node; }} key={row.month} data-month={row.month} className={styles.hit} x={left + band * index} y={top} width={band} height={bottom - top} tabIndex={0} role="button" aria-label={`${row.label}${row.missingMonth ? ": no statement" : row.accepted ? "" : ": in review"}. ${valueRows(row).map(([label, value]) => `${label}: ${format(value as number | null)}`).join(". ")}`} onPointerEnter={() => setActive(index)} onPointerLeave={() => setActive(null)} onFocus={() => setActive(index)} onBlur={() => setActive(null)} onClick={() => setActive(index)} onKeyDown={event => { const next = event.key === "ArrowRight" ? Math.min(rows.length - 1, index + 1) : event.key === "ArrowLeft" ? Math.max(0, index - 1) : event.key === "Home" ? 0 : event.key === "End" ? rows.length - 1 : null; if (next != null) { event.preventDefault(); hits.current[next]?.focus(); } if (event.key === "Escape") setActive(null); if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setActive(index); } }} />)}
        </svg>
        {selected ? <div className={styles.tooltip} role="status" style={{ left: `${Math.max(0, Math.min(100 - (Math.min(270, width) / width * 100), center(active!) / width * 100 - 135 / width * 100))}%` }}><strong>{selected.label}{!selected.accepted ? selected.missingMonth ? " · missing" : " · in review" : ""}</strong>{valueRows(selected).map(([label, value]) => <div key={label}><span>{label}</span><b>{format(value as number | null)}</b></div>)}{selected.balanceIssue ? <small>{selected.balanceIssue}</small> : null}</div> : null}
      </div>
    </> : <p className={styles.note}>No usable monthly statement figures yet.</p>}
    <p id={`${id}-note`} className={styles.note}>Bars: {activity === "net" ? "net movement" : "activity"}, left axis. Lines: reported balances, right axis.{!hasBalance && rows.length ? " Balance trends unavailable in these statements." : ""}{rows.some(row => !row.accepted && !row.missingMonth) ? " Faded months need acceptance." : ""}{!currency ? " Source currency unconfirmed; amounts shown without a symbol." : ""}</p>
    {months.length > rows.length ? <p className={styles.note}>Showing the latest {rows.length} calendar months.</p> : null}
    {model.notes.length ? <p className={styles.note}>{accounts && accounts.length > 1 ? `Balances cover ${accounts.length} selected accounts. ` : ""}{model.notes.join(" ")}</p> : null}
    {showTable && rows.length ? <details className={styles.table}><summary>Statement figures · {rows.length} months</summary><div><table><caption>Statement activity and reported balances{currency ? ` · ${currency}` : " · source currency unconfirmed"}</caption><thead><tr><th>Month</th><th>Deposits</th><th>Withdrawals</th><th>Net movement</th><th>Beginning balance</th><th>Reported average balance</th><th>Ending balance</th></tr></thead><tbody>{rows.map(row => <tr key={row.month}><th scope="row">{row.label}<small>{row.missingMonth ? "No statement" : row.accepted ? "" : "In review"}</small>{row.balanceIssue ? <small>{row.balanceIssue}</small> : null}</th>{[row.deposits, row.withdrawals, row.net, row.beginningBalance, row.averageBalance, row.endingBalance].map((value, index) => <td key={index}>{format(value)}</td>)}</tr>)}</tbody></table></div></details> : null}
  </div>;
}
