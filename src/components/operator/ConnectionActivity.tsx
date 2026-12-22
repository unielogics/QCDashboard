"use client";

import { useEffect, useRef, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Icon } from "@/components/design-system/Icon";
import { Btn, CellChip, Input, Seg, Select, type ChipTone } from "@/components/ds";
import { useAuthedApi } from "@/hooks/useApi";
import { useHoldInView } from "@/hooks/useHoldInView";
import { bankingLink, type BankChange, type BankConnection, type BankFile, type ConnectionActivityPage } from "@/lib/connectionActivity";
import { assetReportStatus, plaidStatusLabels } from "@/lib/plaidStatus";
import styles from "./ConnectionActivity.module.css";

type Locale = "en" | "es";
type View = "connections" | "history";
type Label = { en: string; es: string; tone: ChipTone };
const changes: Record<BankChange["event_type"], Label> = {
  connected: { en: "Connected", es: "Conectado", tone: "ok" },
  disconnected: { en: "Disconnected", es: "Desconectado", tone: "warn" },
  reconnect_required: { en: "Reconnect required", es: "Requiere reconexión", tone: "bad" },
  reconnected: { en: "Reconnected", es: "Reconectado", tone: "ok" },
  paused: { en: "Paused", es: "En pausa", tone: "warn" },
  resumed: { en: "Resumed", es: "Reanudado", tone: "ok" },
  revoked: { en: "Access revoked", es: "Acceso revocado", tone: "bad" },
};
const mail: Record<BankChange["email_state"], Label> = {
  pending: { en: "Email pending", es: "Correo pendiente", tone: "mut" },
  sending: { en: "Sending email", es: "Enviando correo", tone: "acc" },
  sent: { en: "Email accepted by provider", es: "Correo aceptado por el proveedor", tone: "ok" },
  retry: { en: "Email retry pending", es: "Reintento de correo pendiente", tone: "warn" },
  failed: { en: "Email failed", es: "Error de correo", tone: "bad" },
  uncertain: { en: "Email unconfirmed", es: "Correo sin confirmar", tone: "warn" },
  skipped: { en: "Email skipped", es: "Correo omitido", tone: "mut" },
};
const attention = new Set(["reconnect", "error", "overdue", "paused", "disconnected"]);
const intervals: Record<NonNullable<BankConnection["refresh_cadence"]>, Record<Locale, string>> = {
  daily: { en: "Daily", es: "Cada día" },
  every_3_days: { en: "Every 3 days", es: "Cada 3 días" },
  every_5_days: { en: "Every 5 days", es: "Cada 5 días" },
  weekly: { en: "Weekly", es: "Cada semana" },
  biweekly: { en: "Every 2 weeks", es: "Cada 2 semanas" },
  monthly: { en: "Monthly", es: "Cada mes" },
};
const PAGE_SIZE = 5;
const timestamp = (locale: string) => new Intl.DateTimeFormat(locale, {
  month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short",
});
const clock = { en: timestamp("en-US"), es: timestamp("es-US") };

function Time({ value, locale }: { value: string | null; locale: Locale }) {
  if (!value) return <>—</>;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return <>—</>;
  return <time dateTime={value} title={date.toISOString()}>{clock[locale].format(date)}</time>;
}

function LabelChip({ label, locale }: { label: Label | undefined; locale: Locale }) {
  return <CellChip tone={label?.tone}>{label?.[locale] ?? (locale === "es" ? "Desconocido" : "Unknown")}</CellChip>;
}

function Identity({ file, locale }: { file: BankFile; locale: Locale }) {
  const es = locale === "es";
  const destination = bankingLink(file);
  return <div className={styles.identity}>
    <b>{file.business_name}</b>
    {file.institution_name && <span>{file.institution_name}</span>}
    <span className="sub">
      {file.owner_kind === "dealer" ? "Capital OS" : "Funding"}
      {file.item_id && " · " + (es ? "Conexión " : "Link ") + file.item_id.slice(0, 8)}
    </span>
    {destination ? <a className="linky" href={destination} referrerPolicy="no-referrer"
      aria-label={(es ? "Abrir banca de " : "Open banking for ") + file.business_name + (file.institution_name ? " · " + file.institution_name : "")}>
      {es ? "Abrir banca" : "Open banking"} <Icon name="arrowR" size={13} />
    </a> : <span className="sub">{es ? "Sin enlace de banca" : "Banking link unavailable"}</span>}
  </div>;
}

function ConnectionRow({ bank, enabled, locale, onHistory }: {
  bank: BankConnection; enabled: boolean; locale: Locale; onHistory: () => void;
}) {
  const es = locale === "es";
  const report = bank.latest_report_status && assetReportStatus(bank.latest_report_status, locale);
  // One product can still refresh while another needs renewed permission.
  // The service computes the actual due date for authorized products only.
  const automatic = bank.auto_refresh && bank.status !== "disconnected" && bank.status !== "paused";
  const next = enabled && automatic ? bank.next_refresh_at : null;
  const interval = bank.owner_kind === "dealer" && bank.item_id && bank.status !== "disconnected" &&
    bank.refresh_cadence && intervals[bank.refresh_cadence]?.[locale];
  const refreshStatus = !automatic ? (es ? "Actualización automática inactiva" : "Auto-refresh off")
    : !next ? (es ? "Sin actualización programada" : "Auto-refresh not scheduled")
    : bank.status === "reconnect" ? (es ? "Actualización programada" : "Refresh scheduled")
    : (es ? "Actualización automática activa" : "Auto-refresh on");
  return <article className={styles.connection}>
    <Identity file={bank} locale={locale} />
    <div className={styles.state}>
      <LabelChip label={plaidStatusLabels[bank.status]} locale={locale} />
      {bank.item_id && <span className="sub">{refreshStatus}</span>}
      {interval && <span>{es ? "Frecuencia de actividad" : "Activity frequency"} · {interval}</span>}
      {bank.reason && <span>{bank.reason}</span>}
      {report && <span className="sub">{es ? "Informe de activos" : "Asset report"} · {report.label}</span>}
    </div>
    {bank.item_id ? <>
      <dl className={styles.dates}>
        <div><dt>{es ? "Última sincronización" : "Last sync"}</dt><dd><Time value={bank.last_sync_at} locale={locale} /></dd></div>
        <div><dt>{es ? "Última evidencia" : "Latest evidence"}</dt><dd><Time value={bank.last_evidence_at} locale={locale} /></dd></div>
        <div><dt>{es ? "Último cambio" : "Last change"}</dt><dd><Time value={bank.last_change_at} locale={locale} /></dd></div>
        <div><dt>{es ? "Próxima actualización" : "Next refresh"}</dt><dd><Time value={next} locale={locale} /></dd></div>
      </dl>
      <div className={styles.tools}>
        <Btn size="sm" onClick={onHistory}
          aria-label={(es ? "Historial de " : "History for ") + [bank.business_name, bank.institution_name, bank.item_id.slice(0, 8)].filter(Boolean).join(" · ")}>
          <Icon name="history" size={13} />{es ? "Historial" : "History"}
        </Btn>
        <details>
          <summary>{es ? "Detalles" : "Details"}</summary>
          <dl className={styles.dates}>
            {next && interval && bank.next_activity_at && (
              <div><dt>{es ? "Próxima consulta de actividad" : "Next activity check"}</dt><dd><Time value={bank.next_activity_at} locale={locale} /></dd></div>
            )}
            {next && bank.owner_kind === "dealer" && bank.next_statement_at && (
              <div><dt>{es ? "Próxima consulta de PDF bancarios" : "Next statement PDF check"}</dt><dd><Time value={bank.next_statement_at} locale={locale} /></dd></div>
            )}
            <div><dt>{es ? "Conectado" : "Connected"}</dt><dd><Time value={bank.connected_at} locale={locale} /></dd></div>
            <div><dt>{es ? "Registro actualizado" : "Record updated"}</dt><dd><Time value={bank.last_updated_at} locale={locale} /></dd></div>
            <div><dt>{es ? "Último webhook" : "Last webhook"}</dt><dd><Time value={bank.last_webhook_at} locale={locale} /></dd></div>
          </dl>
        </details>
      </div>
    </> : bank.status === "disconnected" ? <dl className={styles.dates}>
      <div><dt>{es ? "Último cambio" : "Last change"}</dt><dd><Time value={bank.last_change_at} locale={locale} /></dd></div>
    </dl> : <span className="sub">{es ? "Aún no hay un banco vinculado." : "No bank linked yet."}</span>}
  </article>;
}

function ChangeRow({ event, locale }: { event: BankChange; locale: Locale }) {
  return <article className={styles.change}>
    <Identity file={event} locale={locale} />
    <div className={styles.state}>
      <LabelChip label={changes[event.event_type]} locale={locale} />
      <Time value={event.occurred_at} locale={locale} />
      {event.reason && <span>{event.reason}</span>}
    </div>
    <div className={styles.state}>
      <LabelChip label={mail[event.email_state]} locale={locale} />
      {event.emailed_at && <Time value={event.emailed_at} locale={locale} />}
    </div>
  </article>;
}

function useActivity(scope: string, view: View, item: string | null) {
  const call = useAuthedApi();
  return useInfiniteQuery({
    queryKey: ["connection-activity", scope, view, item],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam, signal }) => {
      const params = new URLSearchParams();
      if (item) params.set("item_id", item);
      if (pageParam) params.set("before", pageParam);
      const data = await call<ConnectionActivityPage>("/admin/connection-activity" + (params.size ? "?" + params : ""), { signal });
      // Every cursor includes a snapshot. Only the first page supplies current
      // status, and a long event history should retain just one copy.
      return pageParam ? { ...data, connections: [] } : data;
    },
    getNextPageParam: page => page.has_more_events ? page.events.at(-1)?.id : undefined,
    // Do not poll a whole archive while a person is reading older changes.
    refetchInterval: query => query.state.data?.pages.length === 1 ? 60_000 : false,
    staleTime: 30_000,
    gcTime: 0,
    retry: false,
  });
}

// The desk mounts this component only for an active, authenticated super admin.
export function ConnectionActivity({ scope, locale }: { scope: string; locale: Locale }) {
  const es = locale === "es";
  const heading = es ? "Actividad de conexiones" : "Connection activity";
  const [view, setView] = useState<View>("connections");
  const [item, setItem] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [delivery, setDelivery] = useState("all");
  const [limit, setLimit] = useState(PAGE_SIZE);
  const panel = useRef<HTMLElement>(null);
  const [linked, setLinked] = useState(false);
  useEffect(() => {
    const check = () => {
      const { hash, search } = window.location;
      setLinked(hash ? hash === "#connection-activity" : new URLSearchParams(search).get("workspace") === "connection-activity");
    };
    check();
    window.addEventListener("hashchange", check);
    return () => window.removeEventListener("hashchange", check);
  }, []);
  useHoldInView("connection-activity", linked);

  const feed = useActivity(scope, view, item);
  const data = !feed.isError && feed.data?.pages[0];
  const history = view === "history";
  const banks = data ? data.connections : [];
  const selected = item && banks.find(bank => bank.item_id === item);
  const events = data ? [...new Map(feed.data?.pages.flatMap(page => page.events).map(event => [event.id, event])).values()] : [];
  const latest = events[0];
  const search = query.trim().toLocaleLowerCase();
  const matches = (file: BankFile) => !search || [file.business_name, file.institution_name, file.item_id]
    .some(value => value?.toLocaleLowerCase().includes(search));
  const visibleBanks = banks.filter(bank => matches(bank) && (filter === "all" || filter === bank.status ||
    (filter === "attention" && attention.has(bank.status))))
    .sort((a, b) => (plaidStatusLabels[a.status]?.priority ?? 0) - (plaidStatusLabels[b.status]?.priority ?? 0) ||
      (b.last_change_at ?? "").localeCompare(a.last_change_at ?? ""));
  const visibleEvents = events.filter(event => matches(event) && (filter === "all" || filter === event.event_type) &&
    (delivery === "all" || delivery === event.email_state));
  const count = history ? visibleEvents.length : visibleBanks.length;

  function switchTo(next: View, nextItem: string | null = null) {
    if (next === view && nextItem === item) return;
    setView(next);
    setItem(nextItem);
    setFilter("all");
    setQuery("");
    setDelivery("all");
    setLimit(PAGE_SIZE);
    if (nextItem || item) {
      panel.current?.scrollIntoView({ block: "start" });
      panel.current?.focus({ preventScroll: true });
    }
  }

  return <section ref={panel} tabIndex={-1} id="connection-activity" className={styles.panel} aria-label={heading}>
    <div className={styles.top}>
      <div className={styles.line}>
        <h3>{heading}</h3>
        {data && <>
          <CellChip tone={data.plaid_enabled ? "ok" : "bad"}>{data.plaid_enabled
            ? (es ? "Plaid habilitado" : "Plaid enabled")
            : (es ? "Plaid deshabilitado" : "Plaid disabled")}</CellChip>
          <span className="sub">{data.environment}</span>
        </>}
      </div>
      <div className={styles.line}>
        {data && <span className="sub">{es ? "Consultado" : "Checked"} <Time value={data.checked_at} locale={locale} /></span>}
        <Btn size="sm" disabled={feed.isFetching} onClick={() => void feed.refetch()}>
          <Icon name="refresh" size={13} />{es ? "Actualizar actividad" : "Refresh activity"}
        </Btn>
      </div>
    </div>
    {feed.isError ? <div role="alert" className={styles.line}>
      {es ? "No se pudo consultar la actividad. Vuelve a intentarlo." : "Could not load connection activity. Refresh to try again."}
      {item && <Btn size="sm" onClick={() => switchTo("connections")}>{es ? "Volver a conexiones" : "Back to connections"}</Btn>}
    </div> : !data ? <span role="status">{es ? "Consultando conexiones…" : "Loading connections…"}</span> : <>
      <div className={styles.line}>
        <CellChip tone={data.email_ready ? "ok" : "warn"}>
          <Icon name="mail" size={13} />{data.email_ready ? (es ? "Correo habilitado" : "Email alerts enabled") : (es ? "Correo no disponible" : "Email alerts unavailable")}
        </CellChip>
        {data.email_recipient && <span>{data.email_recipient}</span>}
        <span className="sub">{es ? "El historial y las alertas comienzan al activar el servicio." : "History and alerts start at activation."}</span>
      </div>
      {!data.plaid_enabled && <p className={styles.warning}>{es ? "Se muestran los últimos estados guardados. Plaid está deshabilitado." : "Plaid is disabled. These are the last recorded bank states."}</p>}
      {!history && latest && <div className={styles.latest}>
        <span className="sub">{es ? "Último cambio" : "Latest change"}</span>
        <LabelChip label={changes[latest.event_type]} locale={locale} />
        <b>{[latest.business_name, latest.institution_name].filter(Boolean).join(" · ")}</b>
        <Time value={latest.occurred_at} locale={locale} />
        <LabelChip label={mail[latest.email_state]} locale={locale} />
      </div>}
      <div className={styles.controls}>
        <Seg<View> value={view} ariaLabel={es ? "Vista de actividad" : "Activity view"} as="filter"
          onChange={value => switchTo(value)} options={[
            { value: "connections", label: es ? "Conexiones" : "Connections" },
            { value: "history", label: es ? "Historial" : "Event history" },
          ]} />
        <Input type="search" aria-label={es ? "Buscar empresa o banco" : "Search business or bank"} value={query}
          placeholder={es ? "Empresa o banco" : "Business or bank"} onChange={e => { setQuery(e.target.value); setLimit(PAGE_SIZE); }} />
        <Select value={filter} onChange={e => { setFilter(e.target.value); setLimit(PAGE_SIZE); }}
          aria-label={history ? (es ? "Tipo de cambio" : "Change type") : (es ? "Estado de conexión" : "Connection status")}>
          <option value="all">{history ? (es ? "Todos los cambios" : "All changes") : (es ? "Todos los estados" : "All statuses")}</option>
          {!history && <option value="attention">{es ? "Requieren atención" : "Needs attention"} ({banks.filter(bank => attention.has(bank.status)).length})</option>}
          {Object.entries(history ? changes : plaidStatusLabels).map(([key, label]) => <option key={key} value={key}>{label[locale]}</option>)}
        </Select>
        {history && <Select value={delivery} aria-label={es ? "Estado del correo" : "Email status"}
          onChange={e => { setDelivery(e.target.value); setLimit(PAGE_SIZE); }}>
          <option value="all">{es ? "Todos los correos" : "All email statuses"}</option>
          {Object.entries(mail).map(([key, label]) => <option key={key} value={key}>{label[locale]}</option>)}
        </Select>}
      </div>
      {item && <div className={styles.line}>
        <b>{[selected && selected.business_name, selected && selected.institution_name, item.slice(0, 8)].filter(Boolean).join(" · ")}</b>
        <Btn size="sm" onClick={() => switchTo("history")}>{es ? "Todas las conexiones" : "All connections"}</Btn>
      </div>}
      <div className={styles.top}>
        <span className="sub">{history
          ? (es ? "Solo se filtran los cambios cargados." : "Filters apply to loaded events.")
          : (es ? "La sincronización indica una consulta bancaria exitosa. La evidencia corresponde a un informe o estado de cuenta guardado."
            : "Last sync is a successful bank data pull. Evidence means a saved report or statement.")}</span>
        <b role="status">{Math.min(count, limit)} / {count} {history ? (es ? "eventos" : "events") : (es ? "registros" : "records")}</b>
      </div>
      {history ? visibleEvents.slice(0, limit).map(event => <ChangeRow key={event.id} event={event} locale={locale} />)
        : visibleBanks.slice(0, limit).map(bank => <ConnectionRow key={bank.item_id ?? bank.owner_kind + bank.owner_id}
          bank={bank} enabled={data.plaid_enabled} locale={locale} onHistory={() => switchTo("history", bank.item_id)} />)}
      {!count && <p className="sub">{query || filter !== "all" || delivery !== "all"
        ? (es ? "No hay coincidencias en los registros cargados." : "No matches in loaded records.")
        : history ? (es ? "Aún no hay cambios registrados." : "No changes recorded yet.")
        : (es ? "No hay registros de conexión." : "No connection records yet.")}</p>}
      {count > limit ? <Btn size="sm" onClick={() => setLimit(limit + 10)}>{es ? "Mostrar más" : "Show more"} ({count - limit})</Btn>
        : history && feed.hasNextPage && <Btn size="sm" disabled={feed.isFetching} onClick={() => {
          setLimit(count + 10);
          void feed.fetchNextPage();
        }}>{es ? "Cargar eventos anteriores" : "Load older events"}</Btn>}
    </>}
  </section>;
}
