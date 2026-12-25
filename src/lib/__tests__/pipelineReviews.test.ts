import { describe, expect, it, vi } from "vitest";
import { completePipeline, matchesDelivery, reviewMatches, sourceHref, type ApplicationSource } from "@/lib/pipelineReviews";
import { clientSignInTarget } from "@/lib/clientWorkspaces";
import type { UnifiedFilePage } from "@/lib/unifiedOperator";

const id = "171cf821-67ff-4d15-a922-ca43bd41777e";
const capital = { id, received_at: "2026-12-23T11:11:11Z", status: "received", screening: "review", email_status: "uncertain" } as const;
const lead = { stage: "signup", alert_id: id, received_at: capital.received_at, acknowledged_at: null, email_status: "retry" } as const;
const apps: ApplicationSource[] = [
  {}, { working_capital_review: capital }, { playbook_lead: lead },
  { working_capital_review: { ...capital, status: "needs_information", email_status: "sent" } },
  { playbook_lead: { ...lead, stage: "completed", acknowledged_at: capital.received_at, email_status: "delivered" } },
];

describe("Pipeline application review", () => {
  it("distinguishes pending staff review from email status and screening", () => {
    expect(apps.filter(row => reviewMatches(row, "attention"))).toEqual(apps.slice(1, 3));
    expect(apps.filter(row => reviewMatches(row, "pending"))).toEqual([apps[1]]);
    expect(apps.filter(row => reviewMatches(row, "playbook_pending"))).toEqual([apps[2]]);
    expect(apps.filter(row => reviewMatches(row, "needs_information"))).toEqual([apps[3]]);
    expect(apps.filter(row => reviewMatches(row, "playbook_reviewed"))).toEqual([apps[4]]);
    expect(apps.filter(row => reviewMatches(row, "reviews"))).toEqual([apps[1], apps[3]]);
    expect(apps.filter(row => matchesDelivery(row, "attention"))).toEqual([apps[1]]);
    expect(apps.filter(row => matchesDelivery(row, "pending"))).toEqual([apps[2]]);
    expect(apps.filter(row => matchesDelivery(row, "sent"))).toEqual(apps.slice(3));
  });
  it("links only canonical public paths without a tracking or referral payload", () => {
    expect(sourceHref("/es/funding-playbook")).toBe("https://qualifiedcommercial.com/es/funding-playbook");
    for (const path of ["", null, "https://example.com", "//redirect", "/%2e%2e", "/../private", "/apply?id=x", "/a#private"])
      expect(sourceHref(path)).toBeUndefined();
  });
  it("preserves old links and discards invalid IDs and extraneous parameters", () => {
    const origin = "https://app.example.test";
    expect(clientSignInTarget("/admin/working-capital", origin)).toBe("/pipeline?working_capital=reviews");
    expect(clientSignInTarget("/admin/working-capital?review=" + id + "&token=x", origin)).toBe("/pipeline?review=" + id);
    expect(clientSignInTarget("/pipeline?review=/bad&attention=other", origin)).toBe("/pipeline");
    expect(clientSignInTarget("/pipeline?playbook=" + id + "#fragment", origin)).toBe("/pipeline?playbook=" + id);
  });

  const page = (...ids: string[]) => ({ items: ids.map(id => ({ id })), rollup: { total: 4 } }) as UnifiedFilePage;
  it("includes the oldest submitted application across pages", async () => {
    const more = vi.fn().mockResolvedValueOnce(page("3")).mockResolvedValueOnce(page("4"));
    const rows = await completePipeline(page("1", "2"), more);
    expect(more.mock.calls).toEqual([[2], [3]]);
    expect(rows.items.map(row => row.id)).toEqual(["1", "2", "3", "4"]);
  });
  it("does not report misleading totals when pages repeat or are incomplete", async () => {
    await expect(completePipeline(page("1", "2"), async () => page("1", "2"))).rejects.toThrow(/Incomplete/);
    await expect(completePipeline(page("1", "2"), async () => page("2", "3"))).rejects.toThrow(/changed/);
  });
});
