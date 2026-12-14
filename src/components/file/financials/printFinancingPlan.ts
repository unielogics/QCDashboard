import { money, multiple, type Obligation } from "@/lib/financialCockpit";
import type { FinancingRecord } from "@/lib/financingPlan";
import type { FinancingProjection } from "@/lib/financingProjection";
import { loanName } from "@/lib/financingModel";

const date = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", dateStyle: "medium" });
const currency = (amount: number | null) => money(amount, 2);

/** Local illustration of saved terms at today's figures. Keep staff notes and excluded alternatives out. */
export function printFinancingPlan(
  businessName: string,
  record: FinancingRecord,
  projection: FinancingProjection,
  debts: Obligation[],
  annualIncome: number | null,
): boolean {
  const { plan } = record;
  if (!plan || !record.revision) return false;
  const included = plan.loans.filter(loan => loan.included);
  if (!included.length || included.some(loan => !record.versions[loan.id] || !projection.loans[loan.id])) return false;
  const target = window.open("about:blank", "_blank");
  if (!target) return false;
  target.opener = null;
  const doc = target.document;
  doc.title = businessName ? `Financing plan - ${businessName}` : "Financing plan";
  doc.documentElement.lang = "en";
  const style = doc.createElement("style");
  style.textContent = `
    @page { size: landscape; margin: 0.52in; }
    body { margin: 32px auto; padding: 0 24px; max-width: 1050px; color: #172333; font: 10pt/1.4 system-ui, sans-serif; }
    h1 { margin: 6px 0 2px; font-size: 22pt; letter-spacing: -.02em; }
    h2 { margin: 20px 0 6px; font-size: 13pt; break-after: avoid; }
    p { margin: 4px 0; color: #46576a; }
    body > strong { display: block; color: #1b4b9e; font-size: 9pt; text-transform: uppercase; letter-spacing: .09em; }
    table { border-collapse: collapse; width: 100%; font-size: 9pt; margin-bottom: 10px; }
    thead { display: table-header-group; }
    tr { break-inside: avoid; }
    th, td { padding: 7px 5px; vertical-align: top; text-align: left; border-bottom: 1px solid #d7dee9; }
    th { color: #294664; border-bottom-color: #8da3bf; }
    td, h1, p { overflow-wrap: anywhere; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    td.num { white-space: nowrap; }
    .warning { color: #88450d; font-weight: 600; }
    @media print { body { margin: 0; padding: 0; } }
  `;
  doc.head.appendChild(style);
  function line(tag: "strong" | "h1" | "h2" | "p", value: string, className = "") {
    const el = doc.createElement(tag);
    el.className = className;
    el.textContent = value;
    doc.body.appendChild(el);
  }
  function table(headings: string[], rows: string[][], numericFrom: number) {
    const element = doc.createElement("table");
    const header = element.createTHead().insertRow();
    headings.forEach((label, index) => {
      const cell = doc.createElement("th");
      cell.scope = "col";
      if (index >= numericFrom) cell.className = "num";
      cell.textContent = label;
      header.appendChild(cell);
    });
    const body = element.createTBody();
    for (const values of rows) {
      const row = body.insertRow();
      values.forEach((value, index) => {
        const cell = row.insertCell();
        if (index >= numericFrom) cell.className = "num";
        cell.textContent = value;
      });
    }
    doc.body.appendChild(element);
  }

  const basis = { documented: "Documented earnings", working: "Working earnings plan", reviewed: "Reviewed earnings plan" }[plan.basis];
  const updated = record.updated_at ? Date.parse(record.updated_at) : NaN;
  line("strong", "Qualified Commercial · Staff planning illustration only");
  line("h1", businessName ? `Financing plan · ${businessName}` : "Financing plan");
  line("p", [
    `Revision ${record.revision}`, Number.isFinite(updated) && `saved ${date.format(updated)}`,
    `current figures as of ${date.format(new Date())}`, plan.funding_date && `first funding month starts ${plan.funding_date}`,
  ].filter(Boolean).join(" · "));
  line("p", `${basis} · ${currency(annualIncome)} a year` + (plan.income_override != null ? " · Income override applied" : "") +
    (plan.add_backs.length ? ` · Includes ${currency(plan.add_backs.reduce((sum, row) => sum + row.amount, 0))} in annual add-backs` : ""));
  for (const warning of [...projection.errors, ...projection.warnings]) line("p", warning, "warning");

  line("h2", "First year");
  const first = projection.firstYear;
  table(["Period", "Debt service", "Cash freed", "Coverage", "Shortfall on documented earnings"], [
    ["First 12 months", currency(first.service), currency(first.freed), multiple(first.coverage), currency(first.shortfall)],
  ], 1);

  line("h2", "Monthly impact by phase");
  table(["Phase", "Payments retained", "New payments", "Debt service", "Cash freed", "Coverage", "Annual shortfall"],
    [projection.today, ...projection.phases].map(p => [
      p.label, currency(p.retained), currency(p.payments), currency(p.service), currency(p.freed), multiple(p.coverage), currency(p.shortfall),
    ]), 1);
  line("p", "Monthly figures use regular payment equivalents. First-year totals include modeled installments and maturity payments. A dash indicates an unavailable figure.");

  line("h2", "Included financing");
  const name = (id: string) => {
    const loan = included.find(item => item.id === id);
    return loan ? loanName(plan, loan) : "Unresolved loan";
  };
  table(["Loan", "Funder", "Start", "Rate and term", "Repayment", "Principal", "Initial monthly payment"], included.map(loan => {
    const projected = projection.loans[loan.id];
    return [
      `${name(loan.id)} · v${record.versions[loan.id]}`, loan.funder || "Private terms", `Month ${loan.start_month}`,
      `${loan.rate_pct}% · ${loan.term_months} mo` + (loan.io_months ? ` · ${loan.io_months} interest-only` : ""),
      `${loan.structure.replaceAll("_", " ")} · ${loan.frequency}` + (loan.extra_monthly ? ` · ${currency(loan.extra_monthly)} extra per month` : ""),
      currency(projected.amount), currency(projected.monthly),
    ];
  }), 5);

  line("h2", "Sources and uses");
  table(["Loan", "Existing payoffs", "Takeout", "Origination fee", "Closing costs", "Reserve", "Business proceeds"], included.map(loan => {
    const p = projection.loans[loan.id];
    return [name(loan.id), currency(p.payoffs), currency(p.takeout), currency(p.fee), currency(loan.closing_costs), currency(p.reserve), currency(p.funds)];
  }), 1);

  const payoffs = included.flatMap(loan => {
    const rows = loan.debt_ids.map(id => {
      const debt = debts.find(row => row.id === id);
      const payoff = debt?.payoff_requires_review ? null : debt?.payoff ?? debt?.balance ?? null;
      return [name(loan.id), debt?.lender || "Missing debt", `Month ${loan.start_month}`, currency(payoff)];
    });
    if (loan.takeout_id) rows.push([name(loan.id), `Takeout of ${name(loan.takeout_id)}`, `Month ${loan.start_month}`, currency(projection.loans[loan.id].takeout)]);
    return rows;
  });
  if (payoffs.length) {
    line("h2", "Payoff assignments");
    table(["Paid by", "Obligation", "Timing", "Estimated payoff"], payoffs, 3);
  }
  target.focus();
  target.print();
  return true;
}
