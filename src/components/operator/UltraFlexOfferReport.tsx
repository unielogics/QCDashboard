"use client";

import { useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Icon } from "@/components/design-system/Icon";
import { ActionIcon } from "@/components/ds/ActionIcon";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { SOURCES } from "@/lib/applicationFunnel";
import type { FilesOverviewRange } from "@/lib/filesOverview";
import { applicationStartCost, isOfferReport, offerReportPath, type OfferCohort } from "@/lib/ultraflexOffer";
import styles from "./UltraFlexOfferReport.module.css";

type Source = keyof typeof SOURCES;
const CREATIVES = { video_a: "Video A", image_b: "Image B", asset_en: "English asset", core_en: "English search", "": "" };
const RATES = {
  submissions: ["Submission rate", "Submitted applications divided by starts."],
  clicks: ["Apply Now rate", "Visits with a QC Apply Now click divided by landing visits."],
  funded: ["Funding rate", "Confirmed funded loans divided by application starts."],
};
type Rate = keyof typeof RATES;
const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const percent = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 1 });
const time = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit", timeZoneName: "short" });
const money = (value: number | null, denominator?: number) =>
  denominator === 0 ? "N/A" : value === null ? "Unknown" : usd.format(value);

function placement(row: OfferCohort): Source {
  if (row.source === "google") return row.campaign === "ultraflex_search" ? "google_search" : "google_pmax";
  return row.source === "unattributed" ? "unknown" : row.source;
}

// The compatibility endpoint can change between the cockpit read and expansion.
// Recheck small cells and complements before displaying any rate or unit price.
const small = (value: number, minimum: number) => value > 0 && value < minimum;
function withheld(row: OfferCohort, minimum: number) {
  const { landing_visits: visits, apply_clicks: clicks, application_starts: starts,
    application_submissions: submissions, funding_confirmations: funded } = row;
  return [visits, clicks ?? 0, visits - (clicks ?? 0), starts, submissions, funded, starts - submissions, starts - funded]
    .some(value => small(value, minimum));
}

function RateBar({ row, rate }: { row: OfferCohort; rate: Rate }) {
  const count = rate === "clicks" ? row.apply_clicks : rate === "funded" ? row.funding_confirmations : row.application_submissions;
  const base = rate === "clicks" ? row.landing_visits : row.application_starts;
  const ratio = base && count != null ? count / base : null;
  const label = ratio === null ? count == null ? "No data" : "N/A" : percent.format(ratio);
  return <div className={styles.rate}>
    <span aria-hidden className={styles.mobile}>{RATES[rate][0]}</span>
    <span className={styles.srOnly}>{RATES[rate][0]}</span>
    <strong>{label}</strong>
    {ratio !== null && <span aria-hidden className={styles.rail}><i style={{ width: (ratio * 100) + "%" }} /></span>}
  </div>;
}

function Cell({ slot, term, short, value }: {
  slot: string; term: string; short: string; value: number | string;
}) {
  const missing = value === "Unknown" || value === "N/A" || value === "No data" || value === "Hidden";
  return <div style={{ gridArea: slot }} data-missing={missing || undefined}>
    <dt><span className={styles.srOnly}>{term}</span></dt>
    <dd data-label={short}>{typeof value === "number" ? value.toLocaleString("en-US") : value}</dd>
  </div>;
}

function Cohort({ row, rate, minimum }: { row: OfferCohort; rate: Rate; minimum: number }) {
  const screened = row.bank_prequalified_submissions;
  const hidden = screened != null && (small(screened, minimum) || small(row.application_submissions - screened, minimum));
  const source = row.source === "unattributed" ? "Unattributed" : SOURCES[placement(row)];
  const label = [source, CREATIVES[row.content]].filter(Boolean).join(" · ");
  return <article className={styles.row} aria-label={label}>
    <header>
      <h3>{label}</h3>
      <span>{row.campaign ? row.campaign + " / " + row.content : "No recognized platform tag"}</span>
    </header>
    <RateBar row={row} rate={rate} />
    <dl className={styles.ledger}>
      <Cell slot="visits" term="Landing visits" short="Landing visits" value={row.landing_visits} />
      <Cell slot="clicks" term="QC Apply Now clicks" short="QC Apply Now clicks" value={row.apply_clicks ?? "No data"} />
      <Cell slot="starts" term="Applications started" short="Starts" value={row.application_starts} />
      <Cell slot="submitted" term="Applications submitted" short="Submitted" value={row.application_submissions} />
      <Cell slot="screened" term="Bank-prequalified submissions" short="Bank-prequalified" value={hidden ? "Hidden" : screened ?? "Unknown"} />
      <Cell slot="funded" term="Funded loans" short="Funded loans" value={row.funding_confirmations} />
      <Cell slot="spend" term="Matched spend" short="Matched spend" value={money(row.spend_usd)} />
      <Cell slot="perStart" term="Cost per application start" short="Per start" value={money(applicationStartCost(row), row.application_starts)} />
      <Cell slot="perSubmission" term="Cost per submitted application" short="Per submission" value={money(row.cost_per_submission_usd, row.application_submissions)} />
      <Cell slot="perScreened" term="Cost per bank-prequalified submission" short="Per bank pass" value={hidden ? "Hidden" : screened == null ? "Unknown" : money(row.cost_per_bank_prequalified_submission_usd ?? null, screened)} />
      <Cell slot="perFunded" term="Cost per funded loan" short="Per funded loan" value={money(row.cost_per_funded_usd, row.funding_confirmations)} />
    </dl>
  </article>;
}

export function OfferMethod() {
  return <details className={styles.notes}>
    <summary>How QC matches spend and counts outcomes</summary>
    <p>QC counts Apply Now once per website visit. Ad platforms count clicks on the ad separately.
      One visit can lead to several files. Each file counts once per stage. Keep these visit cohorts separate from file creation totals.</p>
    <p>Operations supplies reviewed daily USD spend in a private CSV. Include every New York day, even zero-spend days.
      Match the UltraFlex offer destination, platform, campaign and creative. Use either combined Meta or separate Facebook
      and Instagram amounts for each creative and day. Ad-level costs and native clicks are unavailable here.</p>
    <p>Each unit cost divides matched spend by the count at that stage. Unknown means spend or evidence is incomplete.
      No data means the metric was absent. N/A means the denominator was zero.</p>
    <p>Bank pass counts submissions that passed the final bank screen without a manual hold.
      Qualified lead counts and costs are unavailable. Hidden values protect small groups.</p>
  </details>;
}

function Ledger({ rows, minimum }: { rows: OfferCohort[]; minimum: number }) {
  const [rate, setRate] = useState<Rate>("submissions");
  const hint = useId();
  const paid = rows.filter(row => row.source !== "unattributed");
  const matched = paid.filter(row => row.spend_usd !== null).length;
  if (rows.some(row => withheld(row, minimum))) return <p role="status">Details hidden to protect small groups. Try a longer period.</p>;
  return <>
    <div className={styles.controls}>
      <label>Compare
        <select value={rate} aria-describedby={hint} onChange={event => setRate(event.target.value as Rate)}>
          {Object.entries(RATES).map(([key, [name]]) => <option key={key} value={key}>{name}</option>)}
        </select>
      </label>
      <p id={hint} aria-live="polite">{RATES[rate][1]}</p>
      <span className={styles.coverage} data-complete={paid.length > 0 && matched === paid.length}>
        {paid.length ? "Spend matched for " + matched + " of " + paid.length + " paid rows" : "No paid source identified"}
      </span>
    </div>
    <div className={styles.legend} aria-hidden>
      <span>Source &amp; creative</span><span>{RATES[rate][0]}</span>
      <div><span>Matched<br />spend</span><span>Landing<br />visits</span><span>Apply Now<br />QC clicks</span>
        <span>Started<small>Per start</small></span><span>Submitted<small>Per submission</small></span>
        <span>Bank pass<small>Per pass</small></span><span>Funded<small>Per loan</small></span>
      </div>
    </div>
    {rows.map(row => <Cohort key={placement(row) + "/" + row.content} row={row} rate={rate} minimum={minimum} />)}
  </>;
}

export function UltraFlexOfferReport({ range, source = "all", defaultOpen = false, minimum }: {
  range: FilesOverviewRange; source?: "all" | Source; defaultOpen?: boolean; minimum?: number;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  const api = useAuthedApi(), viewer = useCurrentUser();
  const { role, id: actor } = viewer.data ?? {};
  const allowed = viewer.authReady && Boolean(viewer.authScope && actor) && viewer.data?.account_status !== "suspended"
    && (role === "super_admin" || role === "loan_exec");
  const path = offerReportPath(range);
  const unsupported = source === "direct" || source === "referral" || source === "organic";
  const query = useQuery({
    queryKey: ["ultraflex-offer", viewer.authScope, actor, role, path],
    enabled: allowed && open && Boolean(path) && !unsupported,
    retry: false,
    staleTime: 60_000,
    refetchInterval: open ? 300_000 : false,
    queryFn: async ({ signal }) => {
      if (!allowed || !path || !open || unsupported) throw new Error("Report unavailable");
      const result = await api<unknown>(path, { signal, retryDelaysMs: [] });
      if (signal.aborted) throw new DOMException("Report scope changed", "AbortError");
      if (!isOfferReport(result, range)) throw new Error("Invalid offer report");
      return result;
    },
  });
  if (!allowed) return null;
  const data = query.isError ? undefined : query.data;
  // Cohort matching happens on the complete visit range. Source only selects rows.
  const rows = data?.rows.filter(row => source === "all" || placement(row) === source);
  return <section aria-label="UltraFlex offer" className={styles.panel}>
    <h2>
      <button type="button" aria-controls={id} aria-expanded={open} onClick={() => setOpen(!open)}>
        UltraFlex offer <span>Landing visits and reviewed spend</span>
        <Icon name={open ? "chevU" : "chevD"} size={16} />
      </button>
    </h2>
    <div id={id} hidden={!open} aria-busy={query.isFetching}>
      {open && (!path ? <p role="status">Choose valid dates to see offer activity.</p> :
        unsupported ? <p role="status">Offer visits without a platform tag are unattributed. QC cannot separate direct, referral and organic visits here.</p> :
        query.isError ? <p role="alert">Offer reporting is unavailable. <ActionIcon icon="refresh" label="Retry offer report" onClick={() => void query.refetch()} busy={query.isFetching} /></p> :
        !data ? <p role="status">Loading offer activity…</p> : <>
          <div className={styles.context}>
            <p><strong>{data.period.date_from} to {data.period.date_to}</strong> · New York visit dates. Later outcomes stay with the original visit.</p>
            <div>Updated {time.format(query.dataUpdatedAt)}
              <ActionIcon icon="refresh" label="Refresh offer activity" onClick={() => void query.refetch()} busy={query.isFetching} />
            </div>
          </div>
          {rows?.length ? <Ledger rows={rows} minimum={minimum === undefined ? 0 : Math.max(5, minimum)} /> : <p role="status">{source === "all" ? "No UltraFlex offer activity for these dates." : "No matching offer rows for this source and date range."}</p>}
          <OfferMethod />
        </>)}
    </div>
  </section>;
}
