import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WorkingCapitalProgramGuide } from "../WorkingCapitalProgramGuide";

const identity = vi.hoisted(() => ({ role: "loan_exec" }));
vi.mock("@/hooks/useApi", () => ({
  useAuthedApi: () => vi.fn(),
  useCurrentUser: () => ({ data: { role: identity.role }, authScope: "staff-session" }),
}));
afterEach(() => { identity.role = "loan_exec"; });

const current = {
  program_name: "Example program", criteria_version: 8, terms_version: 5, as_of: "2030-04-10",
  screening_rows: [{ label: "Revenue", guidance: "Latest staff-verified amount" }],
  review_rows: [{ label: "Records", guidance: "Confirm eight months of statements" }],
  pricing_rows: [{ option: "Example option", fee: "Example fee", discount: "Example discount" }],
  pricing_disclosures: ["Approved pricing text"], pricing_note: "Current commercial terms",
};
function render(profileId?: string, publication = "catalog-8") {
  const client = new QueryClient();
  client.setQueryData(["working-capital-program-guide", "staff-session", undefined, "catalog-8"], current);
  client.setQueryData(["working-capital-program-guide", "staff-session", "profile-3", "catalog-8"], {
    ...current, criteria_version: 3, screening_rows: [{ label: "Revenue", guidance: "Pinned verified amount" }],
    pricing_rows: [], pricing_disclosures: ["Freeform revised commercial terms"],
  });
  return renderToStaticMarkup(createElement(QueryClientProvider, { client },
    createElement(WorkingCapitalProgramGuide, { profileId, publication })));
}
describe("published working capital guide", () => {
  it("renders current published criteria, the authored checklist and a separately versioned comparison", () => {
    const html = render();
    for (const entry of ["Published criteria v8", "Published commercial terms v5", "Terms effective 2030-04-10", "Latest staff-verified amount", "Confirm eight months of statements", "Example option", "Approved pricing text"]) {
      expect(html).toContain(entry);
    }
  });
  it("uses the file's pinned criteria and shows revised freeform terms without retaining an old fee", () => {
    const html = render("profile-3");
    for (const entry of ["File criteria v3", "Pinned verified amount", "Freeform revised commercial terms"]) expect(html).toContain(entry);
    expect(html).not.toContain("Latest staff-verified amount");
    expect(html).not.toContain("Example fee");
  });
  it("does not replay stale guide content while a new publication is loading or when the staff role is unavailable", () => {
    expect(render(undefined, "catalog-9")).not.toContain("Latest staff-verified amount");
    identity.role = "dealer_partner";
    expect(render()).toBe("");
  });
});
