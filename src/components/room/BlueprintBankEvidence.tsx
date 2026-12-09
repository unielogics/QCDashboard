import styles from "./BlueprintRoomPanel.module.css";

const METRICS = [
  ["deposits", "Total deposits", "Depósitos totales"],
  ["excluded_deposits", "Non-revenue deposits excluded", "Depósitos no comerciales excluidos"],
  ["eligible_deposits", "Eligible business deposits", "Depósitos comerciales elegibles"],
  ["withdrawals", "Total withdrawals", "Retiros totales"],
  ["average_daily_balance", "Average daily balance", "Saldo diario promedio"],
  ["ending_balance", "Ending balance", "Saldo final"],
  ["negative_balance_days", "Negative-balance days", "Días con saldo negativo"],
  ["nsf_count", "NSF / overdraft events", "Eventos NSF / sobregiro"],
] as const;

/** Blueprint evidence is reviewed from its source, never edited as bank amounts. */
export function BlueprintBankEvidence({months,locale}:{months:unknown[];locale:"en"|"es"}) {
  const t=(en:string,es:string)=>locale==="es"?es:en;
  const currency=new Intl.NumberFormat(locale==="es"?"es-US":"en-US",{style:"currency",currency:"USD",maximumFractionDigits:0});
  const format=(value:unknown,count=false)=>typeof value==="number"&&Number.isFinite(value)?count?String(value):currency.format(value):t("Not confirmed","Sin confirmar");
  return <div aria-label={t("Extracted bank figures","Cifras bancarias extraídas")}>
    {months.filter((row):row is Record<string,unknown>=>Boolean(row)&&typeof row==="object"&&!Array.isArray(row)).map((row,index)=><details className={styles.bankMonth} key={`${String(row.month)}:${index}`}>
      <summary><strong>{String(row.month||t("Statement period","Período del estado"))}</strong><span>{t("Deposits","Depósitos")}: {format(row.deposits)}</span></summary>
      {row.complete_month===false&&<p>{t("This source does not cover a complete month. Add the complete statement before this period can be used.","Esta fuente no cubre un mes completo. Agregue el estado completo antes de usar este período.")}</p>}
      <dl className={styles.worksheetRows}>{METRICS.map(([key,en,es])=><div key={key}><dt>{t(en,es)}</dt><dd>{format(row[key],key==="negative_balance_days"||key==="nsf_count")}</dd></div>)}</dl>
    </details>)}
    <small>{t("Missing source figures stay unconfirmed. Transfers, owner contributions and borrowed funds are not business revenue. Deposits and withdrawals are not tax profit or EBITDA.","Las cifras faltantes quedan sin confirmar. Las transferencias, aportes y fondos prestados no son ingresos comerciales. Los depósitos y retiros no son ganancias fiscales ni EBITDA.")}</small>
  </div>;
}
