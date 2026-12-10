const columns = ["Lender", "Type of debt", "Monthly payment", "Reported balance", "Balance as of", "Closing payoff"];

/** Print a standalone document with only the current debt schedule rows. */
export function printDebtSchedule(businessName: string | undefined, rows: string[][]): boolean {
  const target = window.open("about:blank", "_blank");
  if (!target) return false;
  target.opener = null;

  const doc = target.document;
  doc.title = businessName ? `Debt Schedule - ${businessName}` : "Debt Schedule";
  doc.documentElement.lang = "en";
  const style = doc.createElement("style");
  style.textContent = `
    @page { margin: 0.55in; }
    body { color: #172333; font: 11pt system-ui, sans-serif; margin: 32px; }
    h1 { font-size: 23pt; margin: 0 0 5px; }
    p { margin: 0 0 18px; color: #475568; }
    table { width: 100%; border-collapse: collapse; }
    thead { display: table-header-group; }
    tr { break-inside: avoid; }
    th, td { padding: 8px 6px; border-bottom: 1px solid #cbd2dc; vertical-align: top; }
    th { font-size: 9pt; color: #233b58; text-align: left; }
    td { overflow-wrap: anywhere; }
    :is(th, td):is(:nth-child(3), :nth-child(4), :nth-child(6)) {
      text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums;
    }
    @media print { body { margin: 0; } }
  `;
  doc.head.appendChild(style);

  const title = doc.createElement("h1");
  title.textContent = "Debt Schedule";
  const business = doc.createElement("p");
  business.textContent = businessName ?? "";
  const table = doc.createElement("table");
  const heading = table.createTHead().insertRow();
  for (const label of columns) {
    const cell = doc.createElement("th");
    cell.scope = "col";
    cell.textContent = label;
    heading.appendChild(cell);
  }
  const body = table.createTBody();
  for (const values of rows) {
    const row = body.insertRow();
    for (const value of values) row.insertCell().textContent = value;
  }
  doc.body.replaceChildren(title, ...(businessName ? [business] : []), table);
  target.focus();
  target.print();
  return true;
}
