import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UltraFlexOfferReport } from "../UltraFlexOfferReport";
import type { OfferCohort } from "@/lib/ultraflexOffer";

const state = vi.hoisted(() => ({
  role: "loan_exec", account: "active", ready: true, enabled: false, error: false,
  rows: [] as OfferCohort[],
}));

vi.mock("@/hooks/useApi", () => ({
  useAuthedApi: () => vi.fn(),
  useCurrentUser: () => ({
    authScope: "scope", authReady: state.ready, data: { id: "staff", role: state.role, account_status: state.account },
  }),
}));
vi.mock("@tanstack/react-query", () => ({
  // Return cached data even for disabled queries to verify that stale data never leaks.
  useQuery: ({ enabled }: { enabled: boolean }) => {
    state.enabled = enabled;
    return { data: { period: { date_from: "2026-12-01", date_to: "2026-12-05" }, rows: state.rows },
      isError: state.error, dataUpdatedAt: Date.parse("2026-12-05T15:30:00Z") };
  },
}));

const sample = {
  landing_visits: 2, apply_clicks: 1, application_starts: 8, application_submissions: 6, funding_confirmations: 1,
  spend_usd: null, cost_per_application_start_usd: null, cost_per_submission_usd: null, cost_per_funded_usd: null,
};
const rows: OfferCohort[] = [
  { ...sample, source: "google", medium: "cpc", campaign: "ultraflex_search", content: "core_en",
    spend_usd: 0, cost_per_application_start_usd: 0, cost_per_submission_usd: 0, cost_per_funded_usd: 0 },
  { ...sample, source: "google", medium: "cpc", campaign: "ultraflex_pmax", content: "asset_en" },
  { ...sample, source: "facebook", medium: "paid_social", campaign: "ultraflex_retarget", content: "video_a" },
  { ...sample, source: "instagram", medium: "paid_social", campaign: "ultraflex_retarget", content: "image_b" },
  { ...sample, source: "meta", medium: "paid_social", campaign: "ultraflex_retarget", content: "image_b" },
  { ...sample, source: "unattributed", medium: "", campaign: "", content: "" },
];
type Source = Parameters<typeof UltraFlexOfferReport>[0]["source"];
const render = (source: Source = "all", defaultOpen = true, minimum?: number) => renderToStaticMarkup(createElement(
  UltraFlexOfferReport, { range: { from: "2026-12-01", to: "2026-12-05" }, source, defaultOpen, minimum },
));

describe("UltraFlex offer cohorts", () => {
  beforeEach(() => {
    Object.assign(state, { role: "loan_exec", account: "active", ready: true, error: false, rows });
  });

  it.each([
    ["google_search", "Google Search · English search"], ["google_pmax", "Google Performance Max · English asset"],
    ["facebook", "Facebook · Video A"], ["instagram", "Instagram · Image B"], ["meta", "Meta · placement unknown · Image B"],
    ["unknown", "Unattributed"],
  ] as const)("only shows offer rows for %s", (source, label) => {
    const output = render(source);
    expect(state.enabled).toBe(true);
    expect(output).toContain('aria-label="' + label + '"');
    expect(output.match(/<article/g)).toHaveLength(1);
  });

  it("compares submissions to starts, counts reviewed zeroes as matched and omits unattributed from coverage", () => {
    const output = render();
    expect(output).toContain("Spend matched for 1 of 5 paid rows");
    expect(output).toContain("75%");
    expect(output).toContain("$0.00");
    expect(output).toContain("Unknown");
    expect(output).toContain("Qualified lead counts and costs are unavailable.");
    expect(output).not.toContain("Cost per lead");
    expect(output).not.toContain("300%");
  });

  it.each(["direct", "referral", "organic"] as const)("does not infer %s from unattributed traffic", source => {
    const output = render(source);
    expect(state.enabled).toBe(false);
    expect(output).toContain("cannot separate");
    expect(output).not.toContain("<article");
  });

  it("separates nonempty results without this source from an unmeasurable percentage", () => {
    state.rows = [{ ...rows[1], application_starts: 0, application_submissions: 0, funding_confirmations: 0 }];
    expect(render("facebook")).toContain("No matching offer rows");
    expect(render("google_pmax")).toContain("<strong>N/A</strong>");
  });

  it("withholds small counts, complementary evidence and unit costs on the cockpit path", () => {
    expect(render("all", true, 5)).not.toContain("<article");
    const channel = { ...rows[0], landing_visits: 30, apply_clicks: 20, application_starts: 15,
      application_submissions: 10, funding_confirmations: 5, cost_per_bank_prequalified_submission_usd: 0 };
    for (const passes of [1, 4, 6, 9]) {
      state.rows = [{ ...channel, bank_prequalified_submissions: passes }];
      expect(render("all", true, 5).match(/>Hidden</g)).toHaveLength(2);
    }
    state.rows = [{ ...channel, bank_prequalified_submissions: 5 }];
    expect(render("all", true, 5)).not.toContain(">Hidden<");
    state.rows = [{ ...channel, apply_clicks: 29 }];
    expect(render("all", true, 5)).not.toContain("<article");
  });

  it("hides cached results for collapsed, stale, unauthenticated or suspended access", () => {
    expect(render("all", false)).not.toContain("<article");
    expect(state.enabled).toBe(false);
    state.error = true;
    expect(render()).not.toContain("<article");
    state.error = false;
    state.ready = false;
    expect(render()).toBe("");
    expect(state.enabled).toBe(false);
    state.ready = true;
    state.account = "suspended";
    expect(render()).toBe("");
    expect(state.enabled).toBe(false);
    state.account = "active";
    state.role = "broker";
    expect(render()).toBe("");
    expect(state.enabled).toBe(false);
  });
});
