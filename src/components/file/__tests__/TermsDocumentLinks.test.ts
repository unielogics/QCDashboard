import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { SavedSchedule } from "../TermsDocumentLinks";
import type { TermsDocumentRecord } from "@/lib/termsDocuments";

vi.mock("@/hooks/useApi", () => ({ useAuthedApi: () => vi.fn() }));

const collateral: TermsDocumentRecord = {
  kind: "collateral_schedule", version: 2, title: "Collateral schedule",
  term_kind: "application_term_sheet", term_sheet_id: "sheet-2",
  filename: "collateral-v2.pdf", download_path: "/application-profiles/file/terms-documents/application_term_sheet/sheet-2/collateral_schedule.pdf",
};
function render(records: TermsDocumentRecord[], saved = true) {
  const qc = new QueryClient();
  const sheetId = saved ? "sheet-2" : null, version = saved ? 2 : 0;
  qc.setQueryData(["terms-documents", "file", "application_term_sheet", sheetId, version], { items: records });
  return renderToStaticMarkup(createElement(QueryClientProvider, { client: qc }, createElement(SavedSchedule, {
    profileId: "file", termKind: "application_term_sheet", sheetId, version, kind: "collateral_schedule",
  })));
}
describe("saved collateral and cost documents", () => {
  it("identifies the source version and uses an authenticated download action", () => {
    const html = render([collateral]);
    expect(html).toContain("Filed with saved terms v2");
    expect(html).toContain("Download Collateral schedule, version 2, PDF");
    expect(html).not.toContain(collateral.download_path);
  });
  it("shows the empty state when a historical schedule is unavailable or belongs to different terms", () => {
    const html = render([{ ...collateral, version: 1 }, { ...collateral, term_sheet_id: "different" },
      { ...collateral, term_kind: "production_term_sheet" }, { ...collateral, kind: "investment_closing_costs" }]);
    expect(html).toContain("No schedule was recorded with terms v2.");
    expect(html).not.toContain("Download PDF");
    expect(render([], false)).toContain("Save a terms version to file this PDF.");
  });
});
