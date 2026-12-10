"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api } from "@/lib/api";
import styles from "./BlueprintRoomPanel.module.css";

type Copy = (en: string, es: string) => string;
type Data = {
  revision: number;
  forecast: {
    year: number; filed_year: number | null; fingerprint: string; ready_for_review: boolean; confirmed: boolean;
    missing: string[]; monthly: {month: string; source: string; revenue: number | null}[];
    assumptions: Record<string, number | null>;
    scenarios: Record<string, Record<string, number | null>>;
  };
  drivers: Record<string, number>;
  monthly_actuals: Record<string, Record<string, number>>;
  calendar_year_confirmed: boolean;
  cpa_review?: {reference: string; explanation: string; projected_profit_change: number; confirmed_by_accountant: boolean};
  post_funding?: {use: string; months: Record<string, Record<string, number>>};
};
const endpoint = "/public/resources/blueprint/room/forecast";
const asFields = (data: Record<string, number | null> = {}) => Object.fromEntries(Object.entries(data).map(([key, value]) => [key, value == null ? "" : String(value)]));
const asValues = (data: Record<string, string>) => Object.fromEntries(Object.entries(data).flatMap(([key, value]) => {
  const parsed = Number(value.trim().replace(/[,$]/g, ""));
  return value.trim() && Number.isFinite(parsed) ? [[key, parsed]] : [];
}));

export function BlueprintForecastReview({token, passcode, locale, onChanged}: {
  token: string; passcode: string; locale: "en" | "es"; onChanged: () => void;
}) {
  const t: Copy = (en, es) => locale === "es" ? es : en;
  const [data, setData] = useState<Data | null>(null);
  const [drivers, setDrivers] = useState<Record<string, string>>({});
  const [calendar, setCalendar] = useState(false);
  const [actuals, setActuals] = useState<Record<string, Record<string, string>>>({});
  const [month, setMonth] = useState("");
  const [cpa, setCpa] = useState({reference: "", explanation: "", change: "", confirmed: false});
  const [postUse, setPostUse] = useState("");
  const [postMonths, setPostMonths] = useState<Record<string, Record<string, string>>>({});
  const [postMonth, setPostMonth] = useState("1");
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  const request = useCallback((body: Record<string, unknown> = {}) => api<Data>(endpoint, {
    method: "POST", body: JSON.stringify({room_token: token, passcode, ...body}),
  }), [token, passcode]);
  const adopt = useCallback((value: Data) => {
    setData(value); setDrivers(asFields(value.drivers)); setCalendar(value.calendar_year_confirmed);
    setActuals(Object.fromEntries(Object.entries(value.monthly_actuals).map(([key, values]) => [key, asFields(values)])));
    setMonth(current => value.forecast.monthly.some(row => row.month === current) ? current : (value.forecast.monthly[0]?.month || ""));
    const reviewed = value.cpa_review;
    setCpa({reference: reviewed?.reference || "", explanation: reviewed?.explanation || "",
            change: reviewed?.projected_profit_change == null ? "" : String(reviewed.projected_profit_change),
            confirmed: reviewed?.confirmed_by_accountant === true});
    setPostUse(value.post_funding?.use || "");
    setPostMonths(Object.fromEntries(Object.entries(value.post_funding?.months || {}).map(([key, values]) => [key, asFields(values)])));
    setDirty(false);
  }, []);
  useEffect(() => {
    let active = true;
    void request().then(value => {if (active) adopt(value);})
      .catch(() => {if (active) setError(locale === "es" ? "No pudimos cargar el pronóstico." : "We could not load the forecast.");});
    return () => {active = false;};
  }, [adopt, locale, request]);

  async function change(body: Record<string, unknown>, message: string) {
    if (!data) return;
    setBusy(true); setError(""); setStatus("");
    try {
      adopt(await request({expected_revision: data.revision, ...body}));
      setStatus(message); onChanged();
    } catch (reason) {setError(reason instanceof Error ? reason.message : t("The forecast could not be saved.", "No se pudo guardar el pronóstico."));}
    finally {setBusy(false);}
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void change({
      drivers: asValues(drivers), calendar_year_confirmed: calendar,
      monthly_actuals: Object.fromEntries(Object.entries(actuals).map(([key, fields]) => [key, asValues(fields)])),
      post_funding: {use: postUse, months: Object.fromEntries(Object.entries(postMonths).map(([key, fields]) => [key, asValues(fields)]))},
    }, t("Review the updated assumptions before confirming.", "Revise los supuestos actualizados antes de confirmar."));
  }

  function saveCpa(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void change({cpa_review: {reference: cpa.reference, explanation: cpa.explanation,
      projected_profit_change: asValues({amount: cpa.change}).amount, confirmed_by_accountant: cpa.confirmed}},
    t("Accountant-reviewed alternative saved.", "Alternativa revisada por el contador guardada."));
  }

  const money = new Intl.NumberFormat(locale === "es" ? "es-US" : "en-US", {style: "currency", currency: "USD", maximumFractionDigits: 0});
  const format = (value: number | null | undefined) => value == null ? t("Pending", "Pendiente") : money.format(value);
  const driverFields = [
    ["earlier_sales_growth_pct", t("Earlier sales growth (%)", "Crecimiento previo de ventas (%)")],
    ["earlier_expense_growth_pct", t("Earlier expense growth (%)", "Crecimiento previo de gastos (%)")],
    ["cost_ratio_pct", t("Cost of goods (% of sales)", "Costo de ventas (% de ventas)")],
    ["remaining_monthly_sales", t("Remaining monthly sales", "Ventas mensuales restantes")],
    ["remaining_monthly_expenses", t("Remaining monthly operating expenses", "Gastos operativos mensuales restantes")],
    ["annual_interest", t("Annual interest", "Intereses anuales")],
    ["annual_depreciation", t("Annual depreciation", "Depreciación anual")],
    ["annual_amortization", t("Annual amortization", "Amortización anual")],
    ["downside_sales_pct", t("Lower sales sensitivity (%)", "Sensibilidad de menores ventas (%)")],
    ["upside_sales_pct", t("Higher sales sensitivity (%)", "Sensibilidad de mayores ventas (%)")],
  ];
  const amountFields = [
    ["revenue", t("Revenue", "Ingresos")],
    ["cost_of_goods_sold", t("Cost of goods sold", "Costo de ventas")],
    ["operating_expenses", t("Operating expenses before interest and D&A", "Gastos antes de intereses y D&A")],
  ];
  const missing = {
    filed_period: t("Confirm the latest full-year filed return and period.", "Confirme la última declaración y el período fiscal completo."),
    bank_history_or_books: t("Add three complete bank months or reviewed monthly books.", "Agregue tres meses bancarios completos o libros revisados."),
    revenue_assumptions: t("Confirm sales drivers or provide the missing monthly books.", "Confirme los supuestos de ventas o proporcione los libros faltantes."),
    expense_assumptions: t("Confirm cost assumptions and interest, depreciation and amortization.", "Confirme costos, intereses, depreciación y amortización."),
  };
  const forecast = data?.forecast;
  return <section className={styles.card}>
    <span className={styles.eyebrow}>{t("CURRENT-YEAR FORECAST", "PRONÓSTICO DEL AÑO")}</span>
    <h2>{t("Review and confirm the forecast", "Revise y confirme el pronóstico")}</h2>
    {error && <p role="alert">{error}</p>}{status && <p role="status">{status}</p>}
    {!forecast ? <button type="button" onClick={() => void request().then(adopt).catch(() => setError(t("Try again shortly.", "Inténtelo en un momento.")))}>{t("Refresh forecast", "Actualizar pronóstico")}</button> : <>
      <p>{t("Replace estimates with reviewed accounting actuals when you have them. Confirm the assumptions to add this forecast to your PDF.", "Reemplace estimados con datos contables revisados cuando estén disponibles. Confirme los supuestos para agregar el pronóstico al PDF.")}</p>
      <dl className={styles.worksheetRows}>
        <div><dt>{t("Forecast revenue", "Ingresos proyectados")}</dt><dd>{format(forecast.scenarios.base?.revenue)}</dd></div>
        <div><dt>{t("Forecast EBITDA", "EBITDA proyectado")}</dt><dd>{format(forecast.scenarios.base?.ebitda)}</dd></div>
        <div><dt>{t("Forecast business profit", "Ganancia empresarial proyectada")}</dt><dd>{format(forecast.scenarios.base?.profit)}</dd></div>
      </dl>
      {forecast.missing.length > 0 && <ul>{forecast.missing.map(key => <li key={key}>{missing[key as keyof typeof missing] || key}</li>)}</ul>}
      <form onSubmit={save}>
        <label className={styles.permission}><input type="checkbox" checked={calendar} onChange={event => {setCalendar(event.target.checked); setDirty(true);}}/>
          {t("The filed return covers a calendar year.", "La declaración cubre un año calendario.")}</label>
        <details className={styles.sourceReview}><summary>{t("Review forecast assumptions", "Revisar supuestos del pronóstico")}</summary>
          <div className={styles.formGrid}>{driverFields.map(([key, label]) => <label className={styles.field} key={key}>{label}
            <input type="text" inputMode="decimal" value={drivers[key] || ""} placeholder={asFields(forecast.assumptions)[key] || undefined}
              onChange={event => {setDrivers(previous => ({...previous, [key]: event.target.value})); setDirty(true);}}/>
          </label>)}</div>
        </details>
        <details className={styles.sourceReview}><summary>{t("Replace a month with reviewed books", "Reemplazar un mes con libros revisados")}</summary>
          <label className={styles.field}>{t("Accounting month", "Mes contable")}<select value={month} onChange={event => setMonth(event.target.value)}>
            {forecast.monthly.map(row => <option key={row.month} value={row.month}>{row.month}</option>)}
          </select></label>
          <div className={styles.formGrid}>{amountFields.map(([key, label]) => <label className={styles.field} key={key}>{label}
            <input type="text" inputMode="decimal" value={actuals[month]?.[key] || ""} onChange={event => {
              setActuals(previous => ({...previous, [month]: {...previous[month], [key]: event.target.value}})); setDirty(true);
            }}/>
          </label>)}</div>
        </details>
        <details className={styles.sourceReview}><summary>{t("Plan monthly cash after funding", "Planificar el flujo mensual después del financiamiento")}</summary>
          <label className={styles.field}>{t("Use of funding and expected benefit", "Uso de los fondos y beneficio esperado")}
            <input value={postUse} maxLength={240} onChange={event => {setPostUse(event.target.value); setDirty(true);}}/></label>
          <label className={styles.field}>{t("Month after funding", "Mes después del financiamiento")}
            <select value={postMonth} onChange={event => setPostMonth(event.target.value)}>{Array.from({length: 12}, (_, index) => <option key={index} value={String(index + 1)}>{index + 1}</option>)}</select></label>
          <div className={styles.formGrid}>{[...amountFields,
            ["continuing_payment", t("Continuing monthly debt", "Deuda mensual vigente")],
            ["new_payment", t("Estimated payment on new financing", "Pago estimado del nuevo financiamiento")],
          ].map(([key, label]) => <label className={styles.field} key={key}>{label}
            <input type="text" inputMode="decimal" value={postMonths[postMonth]?.[key] || ""} onChange={event => {
              setPostMonths(previous => ({...previous, [postMonth]: {...previous[postMonth], [key]: event.target.value}})); setDirty(true);
            }}/>
          </label>)}</div>
        </details>
        <div className={styles.actions}><button disabled={busy || !dirty}>{t("Save changes", "Guardar cambios")}</button>
          <button type="button" className={styles.primary} disabled={busy || dirty || forecast.confirmed || !forecast.ready_for_review}
            onClick={() => void change({confirmed_fingerprint: forecast.fingerprint}, t("Forecast confirmed. Your PDF will update.", "Pronóstico confirmado. Su PDF se actualizará."))}>{forecast.confirmed ? t("Forecast confirmed", "Pronóstico confirmado") : t("Confirm forecast assumptions", "Confirmar supuestos")}</button></div>
      </form>
      {forecast.confirmed && <details className={styles.sourceReview}><summary>{t("Document the accountant’s what-if", "Documentar la alternativa del contador")}</summary>
        <form onSubmit={saveCpa}>
          <label className={styles.field}>{t("Form, line or supporting schedule", "Formulario, renglón o anexo")}<input required maxLength={180} value={cpa.reference} onChange={event => setCpa({...cpa, reference: event.target.value})}/></label>
          <label className={styles.field}>{t("Lawful alternative documented by the accountant", "Alternativa permitida documentada por el contador")}<textarea required maxLength={900} value={cpa.explanation} onChange={event => setCpa({...cpa, explanation: event.target.value})}/></label>
          <label className={styles.field}>{t("Change to projected profit", "Cambio en la ganancia proyectada")}<input required inputMode="decimal" value={cpa.change} onChange={event => setCpa({...cpa, change: event.target.value})}/></label>
          <label className={styles.permission}><input type="checkbox" checked={cpa.confirmed} onChange={event => setCpa({...cpa, confirmed: event.target.checked})}/>{t("My accountant reviewed this alternative.", "Mi contador revisó esta alternativa.")}</label>
          <button disabled={busy || !cpa.confirmed}>{t("Save alternative", "Guardar alternativa")}</button>
        </form></details>}
    </>}
  </section>;
}
