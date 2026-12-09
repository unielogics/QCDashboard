"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import styles from "./BankStatementFigures.module.css";
export type BankMonth = Record<string, unknown> & { month?: string };
const NUMBERS = [
  ["deposits", "Total deposits ($)", "Depósitos totales ($)"],
  ["excluded_deposits", "Non-revenue deposits to exclude ($)", "Depósitos no comerciales a excluir ($)"],
  ["withdrawals", "Total withdrawals ($)", "Retiros totales ($)"],
  ["average_daily_balance", "Average daily balance ($)", "Saldo diario promedio ($)"],
  ["ending_balance", "Ending balance ($)", "Saldo final ($)"],
  ["negative_balance_days", "Negative-balance days", "Días con saldo negativo"],
  ["nsf_count", "NSF / overdraft events", "Eventos NSF / sobregiro"],
] as const;
export function BankStatementFigures({ value, locale, onChange, readOnly = false }: {
  value: BankMonth[]; locale: "en" | "es"; onChange?: (rows: BankMonth[]) => void; readOnly?: boolean;
}) {
  const incoming = useMemo(() => value.filter(row => row && typeof row === "object" && !Array.isArray(row)), [value]);
  const [rows, setRows] = useState(incoming);
  const stable = (input: unknown): string => JSON.stringify(input, (_key, item) => item && typeof item === "object" && !Array.isArray(item) ? Object.fromEntries(Object.entries(item).sort(([left], [right]) => left.localeCompare(right))) : item);
  const dirty = useRef(false);
  const t = (en: string, es: string) => locale === "es" ? es : en;
  useEffect(() => {
    if (stable(rows) === stable(incoming)) { dirty.current = false; return; }
    if (!dirty.current) setRows(incoming);
  }, [incoming, rows]);
  function commit(next: BankMonth[]) { dirty.current = true; setRows(next); onChange?.(next); }
  function update(index: number, key: string, item: unknown) {
    commit(rows.map((row, i) => i === index ? { ...row, [key]: item, ...(["deposits", "excluded_deposits"].includes(key) ? { eligible_deposits: null } : {}) } : row));
  }
  function addMonth() {
    const now = new Date(); let index = now.getFullYear() * 12 + now.getMonth() - 1;
    const existing = new Set(rows.map(row => row.month));
    while (existing.has(`${Math.floor(index / 12)}-${String(index % 12 + 1).padStart(2, "0")}`)) index--;
    commit([...rows, { month: `${Math.floor(index / 12)}-${String(index % 12 + 1).padStart(2, "0")}`, complete_month: false }]);
  }
  function money(value: unknown) { return typeof value === "number" && Number.isFinite(value) ? new Intl.NumberFormat(locale === "es" ? "es-US" : "en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value) : t("Unknown", "No confirmado"); }
  return <details className={styles.root} aria-label={readOnly ? t("Extracted bank figures", "Cifras bancarias extraídas") : t("Bank-statement figures", "Cifras de estados bancarios")}>
    <summary>{readOnly ? t("Review extracted bank figures", "Revisar cifras bancarias extraídas") : t("Bank-statement figures", "Cifras de estados bancarios")} <small>{rows.length ? `${rows.length} ${t("months", "meses")}` : t("Optional", "Opcional")}</small></summary>
    <div className={styles.body}><p>{t("Use one operating account and complete calendar months. Only the checks selected for a program affect its analysis. Blank figures stay unknown.", "Use una sola cuenta operativa y meses completos. Solo las verificaciones seleccionadas afectan cada programa. Las cifras en blanco quedan sin confirmar.")}</p>
      {rows.map((row, index) => {
        const total = typeof row.deposits === "number" ? row.deposits : null;
        const excluded = typeof row.excluded_deposits === "number" ? row.excluded_deposits : null;
        const eligible = typeof row.eligible_deposits === "number" ? row.eligible_deposits : total !== null && excluded !== null && excluded >= 0 && excluded <= total ? total - excluded : null;
        return <details key={index} className={styles.month} open={!readOnly && !row.month}>
          <summary><strong>{row.month || t("Statement month", "Mes del estado")}</strong><span>{t("Deposits", "Depósitos")}: {money(total)} · {t("Eligible", "Elegibles")}: {money(eligible)}</span></summary>
          <div className={styles.monthBody}>{row.complete_month === false ? <p className={styles.warning}>{t("This month is not confirmed complete. Add full-month records or confirm corrected full-month figures below.", "Este mes no está confirmado completo. Agregue registros completos o confirme las cifras corregidas abajo.")}</p> : null}
            <div className={styles.grid}><label>{t("Statement month", "Mes del estado")}<input aria-label={`${t("Bank month", "Mes bancario")} ${index + 1}`} type="month" disabled={readOnly} value={row.month || ""} onChange={event => update(index, "month", event.target.value)} /></label>
              {NUMBERS.map(([key, en, es]) => <label key={key}>{t(en, es)}<input aria-label={`${t(en, es)} ${index + 1}`} type="number" step={key === "negative_balance_days" || key === "nsf_count" ? 1 : "any"} disabled={readOnly} value={typeof row[key] === "number" ? String(row[key]) : ""} onChange={event => update(index, key, event.target.value === "" ? null : Number(event.target.value))} />{key === "excluded_deposits" ? <small>{t("Exclude transfers, owner contributions and borrowed funds. Enter 0 only when you confirmed none apply.", "Excluya transferencias, aportes y fondos prestados. Ingrese 0 solo si confirmó que no aplican.")}</small> : null}</label>)}
            </div><p className={styles.eligible}>{t("Eligible business deposits", "Depósitos comerciales elegibles")}: <strong>{money(eligible)}</strong>{row.eligible_deposits != null && row.excluded_deposits == null ? <small>{t("Source-stated eligible amount; edit exclusions to recalculate from total deposits.", "Monto elegible indicado en la fuente; edite exclusiones para recalcular desde depósitos totales.")}</small> : null}</p>
            {!readOnly ? <><label className={styles.confirm}><input type="checkbox" checked={row.complete_month !== false} onChange={event => update(index, "complete_month", event.target.checked)} />{t("I confirm these figures cover the full calendar month for this account.", "Confirmo que estas cifras cubren el mes completo de esta cuenta.")}</label><button type="button" className={styles.remove} onClick={() => commit(rows.filter((_, i) => i !== index))}>{t("Remove month", "Eliminar mes")}</button></> : null}
          </div>
        </details>;
      })}
      {!readOnly ? <button type="button" className={styles.add} disabled={rows.length >= 12} onClick={addMonth}>+ {t("Add statement month", "Agregar mes bancario")}</button> : null}
      <small>{t("Deposits and withdrawals are not tax profit or EBITDA. Missing daily-balance evidence does not become an ending-balance estimate.", "Los depósitos y retiros no son ganancias fiscales ni EBITDA. La falta de saldos diarios no se sustituye por un saldo final.")}</small>
    </div>
  </details>;
}
