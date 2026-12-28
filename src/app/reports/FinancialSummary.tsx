import type { useFilesOverview } from "@/hooks/useFilesOverview";
import { noun, percent, usd, type ExecutiveFinancials } from "./financials";
import styles from "./page.module.css";

type FeeLedger = ExecutiveFinancials["fees"];

function Projections({ query }: { query: ReturnType<typeof useFilesOverview> }) {
  const fees = query.data?.pipeline_earnings;
  const partial = fees?.total_amount == null && Boolean(fees?.known_count);
  const known = partial ? fees?.known_subtotal : fees?.total_amount;
  return <div>
    <h3>Projected fees</h3>
    <strong>{known != null ? usd(known) : query.isLoading ? "Loading…" : "Unavailable"}</strong>
    {fees ? <p>{partial && "Known subtotal · "}{fees.known_count} of {noun(fees.open_file_count, "open file")} with USD estimates
      {fees.unknown_count > 0 && " · " + fees.unknown_count + " unknown"}
      {fees.excluded_currency_count > 0 && " · " + fees.excluded_currency_count + " excluded for currency"}</p>
      : query.isError ? <p role="alert">Could not load projected fees.</p> : <p>Active and approved files</p>}
  </div>;
}

function CalendarCash({ cash, through }: Pick<ExecutiveFinancials, "cash" | "through">) {
  const end = new Date(through + "T12:00:00Z").toLocaleDateString("en-US", {
    month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
  });
  const largest = Math.max(0.01, ...cash.months.map(m => Math.abs(m.net_usd ?? 0)));
  return <section className={styles.cash} aria-label="Recorded fee cash">
    <div className={styles.row}>
      <h3>Recorded fee cash</h3>
      <p>Net YTD <b>{usd(cash.ytd_net_usd)}</b></p>
    </div>
    <p>12 months through {end} ET · USD · Includes all versions of fee obligations.</p>
    {cash.excluded_currency > 0 && <p>{noun(cash.excluded_currency, "record")} excluded for currency.</p>}
    {cash.status === "incomplete" ? <p role="status">Cash totals withheld. Missing dates · {cash.missing_dates}.
      {" "}Unreconciled · {cash.unreconciled}.</p>
      : cash.status === "no_postings" ? <p role="status">No dated USD fee activity recorded in these 12 months.</p>
      : <>
        <p>Receipts post when ACH funds become available or a bank or manual payment arrives.
          Net cash deducts refunds and ACH returns when they post, even if the payment arrived earlier.</p>
        <table aria-label="Monthly fee cash in USD" role="table">
          <thead role="rowgroup"><tr role="row">
            <th role="columnheader" scope="col">Month</th>
            <th role="columnheader" scope="col">Receipts</th>
            <th role="columnheader" scope="col">Refunds</th>
            <th role="columnheader" scope="col">Returns</th>
            <th role="columnheader" scope="col">Net cash</th>
            <th aria-hidden />
          </tr></thead>
          <tbody role="rowgroup">{[...cash.months].reverse().map(row => {
            const label = new Date(row.month + "-01T12:00:00Z").toLocaleDateString("en-US", {
              month: "short", year: "numeric", timeZone: "UTC",
            });
            const net = row.net_usd;
            return <tr key={row.month} role="row">
              <th role="rowheader" scope="row">{label}</th>
              <td role="cell"><span aria-hidden>Receipts</span>{usd(row.receipts_usd)}</td>
              <td role="cell"><span aria-hidden>Refunds</span>{usd(row.refunds_usd)}</td>
              <td role="cell"><span aria-hidden>Returns</span>{usd(row.returns_usd)}</td>
              <td role="cell"><span aria-hidden>Net </span>{usd(net)}</td>
              <td aria-hidden><div>{net != null && <i data-negative={net < 0}
                style={{ width: Math.abs(net) / largest * 50 + "%" }} />}</div></td>
            </tr>;
          })}</tbody>
        </table>
        <p>A dash means no dated posting. A zero net can reflect offsetting receipts and deductions.</p>
      </>}
    <p>This history reflects QC postings. Bank statements may show different settlement dates.</p>
  </section>;
}

function CollectionDetails({ report }: { report: ExecutiveFinancials }) {
  const fees: FeeLedger = report.fees;
  const share = fees.collectible_usd && fees.collected_usd != null ? fees.collected_usd / fees.collectible_usd : null;
  return <>
    {fees.included > 0 && <div className={styles.collection}>
      {share != null && <>
        <b>{percent(share)} of {usd(fees.collectible_usd)} collected</b>
        <div aria-hidden><i style={{ width: (share * 100) + "%" }} /></div>
      </>}
      <p>{fees.fully_collected} paid in full · {fees.partly_collected} partial · {fees.unpaid} unpaid
        {fees.noncollectible > 0 && " · " + fees.noncollectible + " waived or deferred in full"}</p>
    </div>}
    <details className={styles.reconcile}>
      <summary>Reconcile fees and receipts</summary>
      {fees.included > 0 && <><div>
        <dl>
          <div><dt>Gross fees</dt><dd>{usd(fees.gross_usd)}</dd></div>
          <div><dt>Waived</dt><dd>{usd(fees.waived_usd)}</dd></div>
          <div><dt>Deferred</dt><dd>{usd(fees.deferred_usd)}</dd></div>
          <div><dt>Collectible</dt><dd>{usd(fees.collectible_usd)}</dd></div>
        </dl>
        <dl>
          <div><dt>ACH after refunds</dt><dd>{usd(fees.ach_usd)}</dd></div>
          <div><dt>Direct bank receipts</dt><dd>{usd(fees.bank_direct_usd)}</dd></div>
          <div><dt>Manual receipts</dt><dd>{usd(fees.external_usd)}</dd></div>
          <div><dt>Collected</dt><dd>{usd(fees.collected_usd)}</dd></div>
        </dl>
      </div>
      <p>ACH includes {usd(fees.refunded_usd)} in completed refund deductions. Collectible fees exclude waivers and deferrals.</p></>}
      <p>These balances cover current obligations on funded and unfunded files. They include receipts from any year
        and exclude cancelled or replaced obligations. Use the receipt date to measure cash flow for a specific period.</p>
      <p>Earned fees require agreements and evidence of all required milestones. Receipts may arrive at a different time.</p>
      <p>Projections cover active and approved files and may overlap the ledger. Do not add projections, earned fees and collections.</p>
      <CalendarCash cash={report.cash} through={report.through} />
    </details>
  </>;
}

export function FinancialSummary({ report, loading, failed, projections }: {
  report?: ExecutiveFinancials;
  loading: boolean;
  failed: boolean;
  projections: ReturnType<typeof useFilesOverview>;
}) {
  const fees = report?.fees;
  const coverage = fees && fees.included < fees.obligations;
  return <section aria-label="Fee revenue" className={styles.revenue} aria-busy={loading || projections.isFetching}>
    <div className={styles.row}>
      <h2>QC fee revenue</h2>
      {report && <p>Current obligations · All dates · USD · <time dateTime={report.as_of}>
        {new Date(report.as_of).toLocaleString("en-US", { timeZone: report.timezone, month: "short", day: "numeric",
          year: "numeric", hour: "numeric", minute: "2-digit" })} ET
      </time></p>}
    </div>
    {failed ? <p role="alert">Funding confirmations and the fee ledger could not be verified. Refresh reports to retry.</p>
      : !fees ? <p role="status">Loading funding confirmations and fees…</p>
      : coverage ? <p role="status">USD subtotals only. {fees.included} of {noun(fees.obligations, "obligation")} included.
        {" "}{fees.unreconciled} unreconciled · {fees.excluded_currency} excluded for currency.</p>
      : fees.included === 0 ? <p role="status">No current fee obligations recorded.</p> : null}
    <div className={styles.feeTotals}>
      <div>
        <h3>Collected fees</h3>
        <strong>{usd(fees?.collected_usd)}</strong>
        <p>Net receipts from all years</p>
      </div>
      <div>
        <h3>Outstanding</h3>
        <strong>{usd(fees?.outstanding_usd)}</strong>
        <p>Unpaid collectible balance</p>
      </div>
      <div>
        <h3>Earned fees</h3>
        <strong>{usd(fees?.earned_usd)}</strong>
        <p>{fees?.earned_unresolved ? noun(fees.earned_unresolved, "obligation") + " pending evidence" : "Based on verified milestones"}</p>
      </div>
      <Projections query={projections} />
    </div>
    {report && <CollectionDetails report={report} />}
  </section>;
}
