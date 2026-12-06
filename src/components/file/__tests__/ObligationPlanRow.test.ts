import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ObligationPlanRow } from "../cockpit/ObligationRowEditor";
import type { Obligation } from "@/lib/financialCockpit";
import { coveragePayoffRange } from "@/lib/coveragePayoffRange";

const obligation = { id: "row:a", kind: "row", lender: "Oakwood", category: "term_loan", monthly: 1000, balance: 80000, payoff: 79000, in_debt_service: true, count_in_dscr: true, linked_payee: "Oakwood bank debits" } as Obligation;
const render = (canEdit: boolean, on: boolean) => renderToStaticMarkup(createElement(ObligationPlanRow, {
  o: obligation, canEdit, on, onToggleRetire: () => undefined, closingPayoffAmount: 79000,
  payoffRange: coveragePayoffRange({ obligations: [obligation], retire: [obligation.id], recordedPayoffs: { [obligation.id]: 79000 } }),
}));

describe("financial coverage obligations", () => {
  it("shows the exact loan date and balance reduction separately from its payoff quote", () => {
    const html = renderToStaticMarkup(createElement(ObligationPlanRow, { o: { ...obligation, original_amount: 100000, originated_on: "2023-07-03" }, canEdit: true, on: false, onToggleRetire: () => undefined }));
    expect(html).toContain("20.0%");
    expect(html).toContain("2023");
    expect(html).not.toContain("21.0%");
    expect(html.match(/<input/g)).toHaveLength(1);
  });
  it("honors an explicitly unavailable loan-specific percentage from legacy document evidence", () => {
    const html = renderToStaticMarkup(createElement(ObligationPlanRow, { o: { ...obligation, original_amount: 100000, paid_down_pct: null }, canEdit: true, on: false, onToggleRetire: () => undefined }));
    expect(html).not.toContain("20.0%");
    expect(html).toContain("—");
  });
  it("shows saved figures with only the payoff plan checkbox editable", () => {
    const html = render(true, true);
    expect(html).toContain("Oakwood");
    expect(html).toContain("$1,000");
    expect(html).toContain("$80,000");
    expect(html).toContain("Closing payoff");
    expect(html).toContain("$79,000");
    expect(html.match(/<input/g)).toHaveLength(1);
    expect(html).toContain('type="checkbox"');
    expect(html).toContain('checked=""');
    expect(html).not.toContain("<select");
    expect(html).not.toContain("<button");
    expect(html).not.toContain("Oakwood bank debits");
  });
  it("disables payoff plan selection for a reader", () => {
    expect(render(false, false)).toContain('disabled=""');
  });
  it("shows review guidance instead of reusing a payoff from a historical document", () => {
    const html = renderToStaticMarkup(createElement(ObligationPlanRow, { o: { ...obligation, payoff_requires_review: true, payoff_review_reason: "A newer payoff must be reviewed and saved." }, canEdit: true, on: false, onToggleRetire: () => undefined }));
    expect(html).toContain("Recorded payoff");
    expect(html).toContain("Needs review · not used for closing");
    expect(html).toContain("A newer payoff must be reviewed and saved.");
    expect(html).toContain("$80,000");
    expect(html).not.toContain("$79,000");
  });
});
