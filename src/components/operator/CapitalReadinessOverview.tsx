"use client";

import Link from "next/link";
import { useState } from "react";
import { Btn, CellChip, Input, Select, WarnLine, type ChipTone } from "@/components/ds";
import { capitalReadinessBandLabel, capitalReadinessBandTone, listReadinessSummary } from "@/lib/capitalReadiness";
import { fileHref } from "@/lib/fileRoutes";
import { formatUnifiedAmount, isOpenFileRow, operatorFileHref, type PlaidMonitoring, type UnifiedFileRow } from "@/lib/unifiedOperator";
import { assetReportStatus } from "@/lib/plaidStatus";
import styles from "./CapitalReadinessOverview.module.css";

type Locale = "en" | "es";
type Desk = {
  loading: boolean;
  refreshing: boolean;
  failed: boolean;
  updatedAt: number;
  total?: number;
  refresh: () => void;
};

const bands = ["ready_soon", "three_to_six_months", "six_to_twelve_months", "one_plus_year", "insufficient_evidence"] as const;
const auditOrigin = (process.env.NEXT_PUBLIC_AUDIT_APP_URL || "https://audit.qualifiedcommercial.com").replace(/\/+$/, "");
const statusLabels: Record<PlaidMonitoring["status"], { en: string; es: string; tone: ChipTone; priority: number }> = {
  reconnect: { en: "Reconnect", es: "Reconectar", tone: "bad", priority: 0 },
  error: { en: "Sync failed", es: "Error de sincronización", tone: "bad", priority: 1 },
  overdue: { en: "Refresh overdue", es: "Actualización vencida", tone: "warn", priority: 2 },
  disconnected: { en: "Disconnected", es: "Desconectado", tone: "warn", priority: 3 },
  paused: { en: "Paused", es: "En pausa", tone: "warn", priority: 4 },
  pending: { en: "Pending", es: "Pendiente", tone: "acc", priority: 5 },
  active: { en: "Active", es: "Activo", tone: "ok", priority: 6 },
};

// One row per profile. A bank can be linked before the first readiness run.
function fileEntries(rows: UnifiedFileRow[]) {
  const byProfile = new Map<string, { row: UnifiedFileRow; summary: ReturnType<typeof listReadinessSummary>; bank: UnifiedFileRow["plaid_monitoring"] }>();
  for (const row of rows) {
    if (!isOpenFileRow(row) && !row.plaid_monitoring) continue;
    const key = row.profile_id || row.id;
    const prior = byProfile.get(key);
    byProfile.set(key, {
      row: prior?.row.intake_id ? prior.row : row,
      summary: prior?.summary ?? listReadinessSummary(row),
      bank: prior?.bank ?? row.plaid_monitoring,
    });
  }
  return [...byProfile.values()];
}

type Entry = ReturnType<typeof fileEntries>[number];

function needsAttention({ bank }: Entry) {
  return !!bank && bank.status !== "active" && bank.status !== "pending";
}

export function plaidAttentionCount(rows: UnifiedFileRow[]) {
  return fileEntries(rows).filter(needsAttention).length;
}

function bankDetails(entry: Entry, locale: Locale) {
  const { bank } = entry;
  const es = locale === "es";
  if (!bank) return <span className="sub">{bank === null ? (es ? "Sin conexión" : "No connection") : (es ? "Sin datos de Plaid" : "Plaid status unavailable")}</span>;
  const label = statusLabels[bank.status];
  const report = bank.latest_report_status && assetReportStatus(bank.latest_report_status, locale);
  return <>
    <CellChip tone={label?.tone ?? "mut"}>{label?.[locale] ?? (es ? "Desconocido" : "Unknown")}</CellChip>
    {bank.connection_count > 0 && <span className="sub">{es ? "Actualización automática" : "Auto-refresh"} {bank.auto_refresh_count} / {bank.connection_count}</span>}
    {report && <span className="sub">{es ? "Informe" : "Asset report"} · {report.label}</span>}
  </>;
}

function readableDate(value: string | null | undefined, locale: Locale) {
  const at = value && new Date(value);
  return at && Number.isFinite(at.getTime()) ? at.toLocaleDateString(locale === "es" ? "es-US" : "en-US", { month: "short", day: "numeric", year: "numeric" }) : "—";
}

function MonitoringList({ entries, locale, desk, loaded }: { entries: Entry[]; locale: Locale; desk: Desk; loaded: number }) {
  const es = locale === "es";
  const [filter, setFilter] = useState("plaid");
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(5);
  const query = search.toLocaleLowerCase().trim();
  const banks = entries.filter(entry => entry.bank);
  const attention = banks.filter(needsAttention);
  const enabled = banks.filter(({ bank }) => bank?.status === "active");
  const candidates = filter === "plaid" ? banks : filter === "attention" ? attention : filter === "active" ? enabled
    : filter === "all" ? entries.filter(entry => entry.row.intake_id || entry.bank || entry.summary)
    : entries.filter(entry => isOpenFileRow(entry.row) && entry.summary?.band === filter);
  const priority = ({ bank }: Entry) => bank ? statusLabels[bank.status]?.priority ?? 0 : 7;
  const visible = candidates.filter(({ row }) => !query || [row.title, row.business_name, row.label, row.client_name, row.ref]
    .some(value => value?.toLocaleLowerCase().includes(query)))
    .sort((a, b) => priority(a) - priority(b));
  const unavailable = entries.length > 0 && !entries.some(({ bank }) => bank !== undefined);
  return <section className={styles.monitor} aria-label={es ? "Monitoreo de Plaid" : "Plaid monitoring"}>
    <div className={styles.actions}>
      <div>
        <h3>{es ? "Monitoreo de Plaid" : "Plaid monitoring"}</h3>
        {desk.updatedAt > 0 && <span className="sub">{es ? "Consultado" : "Checked"} {new Date(desk.updatedAt).toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" })}</span>}
      </div>
      <Btn size="sm" disabled={desk.refreshing} onClick={desk.refresh}>{es ? "Actualizar estado" : "Refresh status"}</Btn>
    </div>
    {desk.failed ? <WarnLine>{es ? "No se pudo consultar el estado. Vuelve a intentarlo." : "Could not load readiness and Plaid status. Refresh to try again."}</WarnLine>
      : desk.loading ? <div role="status">{es ? "Consultando…" : "Loading status…"}</div>
      : <>
        {unavailable && <WarnLine>{es ? "Estado de Plaid no disponible. Abre Banca para comprobar cada expediente." : "Plaid status unavailable. Open Banking to check an individual file."}</WarnLine>}
        {desk.total != null && desk.total > loaded && <WarnLine>{es ? `Solo se muestran ${loaded} de ${desk.total} expedientes.` : `Showing only the first ${loaded} of ${desk.total} files.`}</WarnLine>}
        <div className={styles.actions}>
          <Select aria-label={es ? "Filtrar expedientes" : "Filter monitored files"} value={filter}
            onChange={event => { setFilter(event.target.value); setLimit(5); }}>
            <option value="plaid">{es ? "Expedientes de Plaid" : "Plaid files"} ({banks.length})</option>
            <option value="attention">{es ? "Requieren atención" : "Needs attention"} ({attention.length})</option>
            <option value="active">{es ? "Monitoreo activo" : "Active monitoring"} ({enabled.length})</option>
            <option value="all">{es ? "Todos los expedientes cargados" : "All loaded files"}</option>
            <optgroup label={es ? "Preparación de capital" : "Capital Readiness"}>
              {bands.map(band => <option value={band} key={band}>{capitalReadinessBandLabel(band, locale)}</option>)}
            </optgroup>
          </Select>
          <Input type="search" aria-label={es ? "Buscar expediente" : "Find a file"} placeholder={es ? "Empresa o cliente" : "Business or client"} value={search}
            onChange={event => { setSearch(event.target.value); setLimit(5); }} />
          {!unavailable && <span className="sub">{enabled.length} {es ? "activos" : "active"} · {attention.length} {es ? "requieren atención" : attention.length === 1 ? "needs attention" : "need attention"} · {banks.length - enabled.length - attention.length} {es ? "pendientes" : "pending"}</span>}
        </div>
        {visible.slice(0, limit).map(entry => {
          const { row, bank, summary } = entry;
          const name = row.title || row.business_name || row.label || row.client_name || row.ref || row.id;
          return <article key={row.id} className={styles.file}>
            <div>
              <Link className="linky" href={row.intake_id ? fileHref(row.intake_id, "financials") : operatorFileHref(row)} prefetch={false}>{name}</Link>
              {!isOpenFileRow(row) && <span className="sub">{es ? "Expediente cerrado" : "Closed file"}</span>}
              {summary ? <span className="sub">{capitalReadinessBandLabel(summary.band, locale)}{summary.score != null && ` · ${Math.round(summary.score)}/100`}{summary.as_of && ` · ${readableDate(summary.as_of, locale)}`}</span>
                : <span className="sub">{es ? "Sin evaluación de preparación" : "Readiness not calculated"}</span>}
            </div>
            <div>{bankDetails(entry, locale)}</div>
            <div>
              {bank && <><span className="sub">{es ? "Última evidencia" : "Latest evidence"} · {readableDate(bank.last_evidence_at, locale)}</span>
                <span className="sub">{es ? "Próxima actualización" : "Next refresh"} · {bank.auto_refresh_count > 0 ? readableDate(bank.next_refresh_at, locale) : "—"}</span></>}
            </div>
            {row.intake_id ? <Link className="linky" prefetch={false} href={fileHref(row.intake_id, "banking")} aria-label={es ? `Abrir banca de ${name}` : `Open banking for ${name}`}>{es ? "Banca" : "Banking"} →</Link>
              : row.dealer_id && <a className="linky" href={`${auditOrigin}/dealers/${encodeURIComponent(row.dealer_id)}/documents#plaid`} referrerPolicy="no-referrer" aria-label={es ? `Abrir banca de ${name}` : `Open banking for ${name}`}>{es ? "Banca" : "Banking"} →</a>}
          </article>;
        })}
        {!visible.length && <span className="sub" role="status">{filter === "plaid" && !query
          ? (es ? "Elige todos los expedientes y abre Banca para solicitar la conexión del cliente." : "Choose All loaded files and open Banking to request a client connection.")
          : (es ? "No hay coincidencias." : "No matching files.")}</span>}
        {limit < visible.length && <Btn size="sm" onClick={() => setLimit(limit + 10)}>{es ? "Mostrar más" : "Show more"} ({visible.length - limit})</Btn>}
      </>}
  </section>;
}

export function CapitalReadinessOverview({ rows, locale, desk }: { rows: UnifiedFileRow[]; locale: Locale; desk?: Desk }) {
  const all = fileEntries(rows);
  const entries = all.filter((entry): entry is Entry & { summary: NonNullable<Entry["summary"]> } => isOpenFileRow(entry.row) && !!entry.summary);
  if (!entries.length && !desk) return null;
  const summaries = entries.map(entry => entry.summary);
  const counts = new Map<string, number>();
  const values = new Map<string, number>();
  summaries.forEach((item) => counts.set(item.band, (counts.get(item.band) ?? 0) + 1));
  entries.forEach(({ row, summary }) => values.set(summary.band, (values.get(summary.band) ?? 0) + Number(row.requested_amount ?? row.amount ?? 0)));
  const scores = summaries.map((item) => item.score).filter((score): score is number => score != null).sort((left, right) => left - right);
  const median = scores.length ? scores.length % 2
    ? scores[Math.floor(scores.length / 2)]
    : (scores[scores.length / 2 - 1] + scores[scores.length / 2]) / 2
    : null;

  const es = locale === "es";
  const criticalBlockers = summaries.reduce((sum, item) => sum + Number(item.critical_blocker_count ?? 0), 0);
  const overdueMilestones = summaries.reduce((sum, item) => sum + Number(item.overdue_milestone_count ?? 0), 0);
  return (
    <section id="capital-readiness" className="capital-readiness-dashboard" aria-label={es ? "Resumen de preparación de capital" : "Capital Readiness overview"}>
      <div className="dashboard-secondary-heading"><span className="lbl">{es ? "Preparación de capital" : "Capital Readiness"}</span><span className="sub">{es ? "Preparación financiera orientativa · separada de la documentación y las decisiones de crédito." : "Advisory financial preparation · separate from evidence completion and underwriting decisions."}</span></div>
      {desk && <MonitoringList entries={all} locale={locale} desk={desk} loaded={rows.length} />}
      {entries.length > 0 && <div className="capital-readiness-dashboard-grid">
        {bands.slice(0, 4).map((band) => <div key={band}><CellChip tone={capitalReadinessBandTone(band)}>{capitalReadinessBandLabel(band, locale)}</CellChip><strong>{counts.get(band) ?? 0}</strong><span className="sub">{formatUnifiedAmount(values.get(band) ?? 0)} {es ? "solicitado" : "requested"}</span></div>)}
        <div><span className="lbl">{es ? "Puntaje mediano" : "Median score"}</span><strong>{median == null ? "—" : Math.round(median)}</strong><span className="sub">{scores.length} {es ? "con puntaje" : "scored"} · {counts.get("insufficient_evidence") ?? 0} {es ? "requieren evidencia" : "need evidence"}</span></div>
        <div><span className="lbl">{es ? "Bloqueos críticos" : "Critical blockers"}</span><strong>{criticalBlockers}</strong><span className="sub">{es ? `En ${entries.length} expedientes cargados` : `Across ${entries.length} loaded file${entries.length === 1 ? "" : "s"}`}</span></div>
        <div><span className="lbl">{es ? "Hitos vencidos" : "Overdue milestones"}</span><strong>{overdueMilestones}</strong><span className="sub">{es ? "Solo expedientes cargados" : "Loaded files only"}</span></div>
      </div>}
    </section>
  );
}
