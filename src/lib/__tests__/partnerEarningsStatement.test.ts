import { describe, expect, it } from "vitest";
import { loadPartnerEarningsStatement } from "../partnerEarningsStatement";
import type { PartnerEarning, PartnerEarnings } from "../partnerWorkspace";
const item = (id: number): PartnerEarning => ({ id: `payable-${id}`, intake_id: `intake-${id}`, business_name: `Business ${id}`, program_key: "dscr", agreement_id: "agreement", agreement_status: "approved", method: "percent", value: 1.5, basis: "funded_principal", projected_cents: 10000, earned_cents: 5000, paid_cents: 2500, outstanding_cents: 2500, requires_review: false, expected_version: 1, beneficiary_company_id: "firm", origin_user_id: "partner", ledger: [] });
const page = (offset: number, total = 205): PartnerEarnings => ({ items: Array.from({ length: Math.min(100, total - offset) }, (_, index) => item(offset + index)), total, offset, limit: 100, summary: { projected_cents: null, known_projected_cents: 200000, unknown_count: 5, earned_cents: 100000, paid_cents: 50000, outstanding_cents: 50000, currency: "USD" }, agreements: [{ id: "agreement", company_id: "firm", program_key: "dscr", method: "percent", value: 1.5, basis: "funded_principal", effective_from: "2026-12-01" }] });
const offsetOf = (path: string) => Number(new URL(path, "https://synthetic.test").searchParams.get("offset"));
describe("complete partner earnings statements", () => {
  it("collects more than two maximum-size pages and preserves the server summary and agreement", async () => {
    const calls: string[] = [];
    const result = await loadPartnerEarningsStatement(async path => { calls.push(path); return page(offsetOf(path)); });
    expect(calls.map(offsetOf)).toEqual([0, 100, 200]); expect(calls.every(path => path.endsWith("limit=100"))).toBe(true);
    expect(result.items).toHaveLength(205); expect(result.items[0].intake_id).toBe("intake-0"); expect(result.items[204].intake_id).toBe("intake-204");
    expect(result).toMatchObject({ total: 205, offset: 0, limit: 205, summary: page(0).summary, agreements: page(0).agreements });
  });
  it("returns an empty complete statement without inventing projected amounts", async () => {
    const source = { ...page(0, 0), summary: { ...page(0, 0).summary, projected_cents: 0, known_projected_cents: 0, unknown_count: 0 } };
    expect(await loadPartnerEarningsStatement(async () => source)).toMatchObject({ items: [], total: 0, limit: 0, summary: source.summary });
  });
  it("rejects the whole statement when a later page fails", async () => {
    const calls: number[] = [];
    await expect(loadPartnerEarningsStatement(async path => { const offset = offsetOf(path); calls.push(offset); if (offset) throw new Error("Second page failed"); return page(0); })).rejects.toThrow("Second page failed");
    expect(calls).toEqual([0, 100]);
  });
  it.each(["total", "summary", "agreements"] as const)("rejects changed %s instead of mixing reporting snapshots", async key => {
    await expect(loadPartnerEarningsStatement(async path => { const offset = offsetOf(path); const result = page(offset); if (offset) { if (key === "total") result.total += 1; if (key === "summary") result.summary.paid_cents += 1; if (key === "agreements") result.agreements[0].value = 2; } return result; })).rejects.toThrow("Earnings changed");
  });
  it("rejects overlaps and incomplete pages even when reported totals stay unchanged", async () => {
    for (const missing of [false, true]) await expect(loadPartnerEarningsStatement(async path => { const offset = offsetOf(path), result = page(offset); if (offset) result.items = missing ? [] : [item(0), ...result.items.slice(1)]; return result; })).rejects.toThrow("Nothing was downloaded");
  });
  it("preserves scope cancellation and never requests another page", async () => {
    const calls: number[] = [], cancellation = new DOMException("Firm changed", "AbortError");
    await expect(loadPartnerEarningsStatement(async path => { const offset = offsetOf(path); calls.push(offset); if (offset) throw cancellation; return page(0); })).rejects.toBe(cancellation); expect(calls).toEqual([0, 100]);
  });
  it("accepts equivalent summary key ordering without recalculating money", async () => {
    const result = await loadPartnerEarningsStatement(async path => { const offset = offsetOf(path), result = page(offset, 101); if (offset) result.summary = Object.fromEntries(Object.entries(result.summary).reverse()) as PartnerEarnings["summary"]; return result; });
    expect(result.items).toHaveLength(101); expect(result.summary.projected_cents).toBeNull(); expect(result.summary.known_projected_cents).toBe(200000);
  });
});
