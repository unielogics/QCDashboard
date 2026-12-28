import { describe, expect, it } from "vitest";
import { funnelPath, isFunnelReport, type ApplicationCohort } from "../applicationFunnel";

const period = { date_from: "2026-12-03", date_to: "2026-12-07", timezone: "America/New_York" };
const range = { from: period.date_from, to: period.date_to };
const stage = (reached: number, median_minutes: number | null = null) => ({ reached, median_minutes });
function row(): ApplicationCohort {
  return {
    product: "ultraflex", source: "google_search", starts: 30,
    milestones: {
      verified: stage(25, 1), verification: stage(25, 1), access: stage(25, 2), business: stage(25),
      bank: stage(20), plaid: stage(15), manual: stage(10), statements: stage(15), bank_check: stage(15),
      roster: stage(15), owner_ids: stage(10), submitted: stage(10), reviewed: stage(5, 15), funded: null,
    },
    unavailable: [], gaps: { verified: 5, verification: 0, access: 0, business: 0, bank: 5, statements: 5,
      bank_check: 0, roster: 0, owner_ids: 5, submitted: 0, other: 0 },
  };
}
const report = (...rows: unknown[]) => ({ period, minimum: 5, small_groups_hidden: true, rows });
const valid = (...rows: unknown[]) => isFunnelReport(report(...rows), range);

describe("Application funnel", () => {
  it("allows known source groups and does not invent a paid origin for EZ", () => {
    expect(valid(row(), { ...row(), source: "organic" })).toBe(true);
    const ez = { product: "ez_term", source: "unknown", starts: 7, unavailable: [], gaps: {},
      milestones: { verified: stage(7), submitted: null, reviewed: null, funded: stage(0) } };
    expect(valid(row(), ez)).toBe(true);
    expect(valid({ ...ez, source: "google_search" })).toBe(false);
    expect(valid(row(), row())).toBe(false);
    expect(valid({ ...row(), source: "__proto__" })).toBe(false);
    expect(valid({ ...row(), ad_id: "123" })).toBe(false);
    expect(valid({ ...row(), source: "private@example.test" })).toBe(false);
  });
  it("rejects small cells, inconsistent totals and timing without data", () => {
    const fixture = row();
    for (const value of [1, 4, 26, 29, -1, 31, "30", 4.5]) {
      expect(valid({ ...fixture, milestones: { ...fixture.milestones, bank: stage(value as number) } })).toBe(false);
    }
    expect(valid({ ...fixture, gaps: { ...fixture.gaps, owner_ids: 0 } })).toBe(false);
    expect(valid({ ...fixture, gaps: { ...fixture.gaps, owner_ids: null } })).toBe(false);
    expect(valid({ ...fixture, gaps: { ...fixture.gaps, owner_ids: null, verified: null } })).toBe(true);
    expect(valid({ ...fixture, milestones: { ...fixture.milestones, funded: stage(0, 1) } })).toBe(false);
    expect(valid({ ...fixture, unavailable: ["roster"] })).toBe(false);
    expect(valid({ ...fixture, unavailable: ["roster"], milestones: { ...fixture.milestones, roster: null } })).toBe(true);
  });
  it("isolates the reporting window and sends only dates and the reporting timezone", () => {
    expect(isFunnelReport(report(), range)).toBe(true);
    expect(isFunnelReport({ ...report(), minimum: 1 }, range)).toBe(false);
    expect(isFunnelReport(report(row()), { ...range, from: "2026-12-02" })).toBe(false);
    expect(funnelPath({ ...range, from: "bad" })).toBeNull();
    expect(funnelPath(range)).toBe("/admin/ai-underwriter-leads/application-funnel?date_from=2026-12-03&date_to=2026-12-07&timezone=America%2FNew_York");
  });
});
