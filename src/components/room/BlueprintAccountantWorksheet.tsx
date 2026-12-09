import styles from "./BlueprintRoomPanel.module.css";

type Source = { reference: string; page?: number; form?: string; line?: string };
type WorksheetRow = {
  key: string;
  label: string;
  value: number | string | null;
  source_value?: number | null;
  unit: "currency" | "count" | "text";
  state: "confirmed" | "calculated" | "pending" | "conflict";
  note?: string;
  sources?: Source[];
};
export type AccountantWorksheet = {
  title: string;
  summary: string;
  sections: { key: string; title: string; period_label?: string; rows: WorksheetRow[]; notes?: string[] }[];
  next_return_targets: {
    program_key: string;
    program_name: string;
    target_earnings_min?: number | null;
    target_earnings_max?: number | null;
    additional_earnings_needed_min?: number | null;
    additional_earnings_needed_max?: number | null;
    note?: string;
  }[];
  review_prompts: { key: string; title: string; detail: string }[];
  conflicts: { key: string; label: string; detail: string }[];
  disclosures: string[];
};

export function BlueprintAccountantWorksheet({ worksheet, locale, includeProgramTargets = true }: { worksheet: AccountantWorksheet; locale: "en" | "es"; includeProgramTargets?: boolean }) {
  const t = (en: string, es: string) => locale === "es" ? es : en;
  const currency = new Intl.NumberFormat(locale === "es" ? "es-US" : "en-US", {
    style: "currency", currency: "USD", minimumFractionDigits: 0, maximumFractionDigits: 2,
  });
  const pending = t("Pending", "Pendiente");
  const figures = (value: WorksheetRow["value"], unit: WorksheetRow["unit"]) => {
    if (value == null) return pending;
    return unit === "currency" && typeof value === "number" ? currency.format(value) : String(value);
  };
  const range = (low?: number | null, high?: number | null) => {
    if (low == null || high == null) return pending;
    if (low === high) return currency.format(low);
    return `${currency.format(low)} – ${currency.format(high)}`;
  };
  const rowStates = {
    confirmed: t("Confirmed", "Confirmado"),
    calculated: t("Calculated", "Calculado"),
    pending,
    conflict: t("Review needed", "Requiere revisión"),
  };
  return (
    <details className={`${styles.card} ${styles.worksheet}`}>
      <summary>{worksheet.title}</summary>
      <p>{worksheet.summary}</p>
      {worksheet.sections.map(section => (
        <section key={section.key}>
          <h3>{section.title}</h3>
          {section.period_label && <p>{section.period_label}</p>}
          <dl className={styles.worksheetRows}>
            {section.rows.map(row => (
              <div key={row.key}>
                <dt>{row.label}</dt>
                <dd>
                  <strong>{figures(row.value, row.unit)}</strong>
                  <span className={styles.rowState}>{rowStates[row.state]}</span>
                  {row.source_value != null && row.source_value !== row.value && (
                    <p>{t("Extracted figure", "Cifra extraída")}: {figures(row.source_value, row.unit)}</p>
                  )}
                  {row.note && <p>{row.note}</p>}
                  {!!row.sources?.length && <p>{row.sources.map(source => [
                    source.reference, source.form,
                    source.line && `${t("line", "línea")} ${source.line}`,
                    source.page && `${t("page", "página")} ${source.page}`,
                  ].filter(Boolean).join(" · ")).join(", ")}</p>}
                </dd>
              </div>
            ))}
          </dl>
          {section.notes?.map(note => <p key={note}>{note}</p>)}
        </section>
      ))}
      {includeProgramTargets && !!worksheet.next_return_targets.length && (
        <section>
          <h3>{t("Earnings to plan for", "Ganancias para planificar")}</h3>
          {worksheet.next_return_targets.map(program => (
            <div className={styles.worksheetTarget} key={program.program_key}>
              <strong>{program.program_name}</strong>
              <p>{t("Published policy target", "Objetivo según reglas publicadas")}: {range(program.target_earnings_min, program.target_earnings_max)}</p>
              <p>{t("Additional annual earnings needed", "Ganancias anuales adicionales necesarias")}: {range(program.additional_earnings_needed_min, program.additional_earnings_needed_max)}</p>
              {program.note && <p>{program.note}</p>}
            </div>
          ))}
        </section>
      )}
      {!!worksheet.conflicts.length && (
        <section>
          <h3>{t("Figures to reconcile", "Cifras por conciliar")}</h3>
          <ul>{worksheet.conflicts.map(item => <li key={item.key}><strong>{item.label}</strong> {item.detail}</li>)}</ul>
        </section>
      )}
      {!!worksheet.review_prompts.length && (
        <section>
          <h3>{t("Discuss with your accountant", "Hable con su contador")}</h3>
          <ul>{worksheet.review_prompts.map(item => <li key={item.key}><strong>{item.title}</strong> {item.detail}</li>)}</ul>
        </section>
      )}
      {worksheet.disclosures.map(disclosure => <small key={disclosure}>{disclosure}</small>)}
    </details>
  );
}
