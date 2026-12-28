import { describe, expect, it } from "vitest";
import { closeHistory } from "@/app/reports/closeHistory";
import { LoanStage } from "@/lib/enums.generated";

const funded = (close_date: string | null, amount = 12345.67) => ({
  stage: LoanStage.FUNDED, close_date, amount,
});

describe("Executive Reports, funded-stage close history", () => {
  it("keeps calendar month boundaries and only counts each recorded close once", () => {
    const { months, omitted } = closeHistory([
      funded("2024-01-31"), funded("2024-02-01"), funded("2024-02-29"),
      funded("2025-01-01"), funded("2025-01-27"),
      { ...funded("2024-08-05"), stage: LoanStage.CLOSING },
    ], "2025-01-27");
    expect(months).toHaveLength(12);
    expect(months[0]).toMatchObject({ key: "2024-02", count: 2, value: 24691.34 });
    expect(months[11]).toMatchObject({ key: "2025-01", count: 2, value: 24691.34 });
    expect(months.slice(1, -1).every(m => m.count === 0 && m.value === 0)).toBe(true);
    expect(omitted).toBe(0);
  });

  it("flags undated, invalid and future closes and never spreads those dollars across the chart", () => {
    const { months, omitted } = closeHistory([
      funded(null), funded("2026-02-29"), funded("2026-12-24"), funded("2027-01-03"),
    ], "2026-12-23");
    expect(omitted).toBe(4);
    expect(months.every(m => m.count === 0 && m.value === 0)).toBe(true);
  });

  it("withholds an incomplete amount but keeps the recorded count", () => {
    const { months } = closeHistory([
      funded("2026-01-10", 0.1), funded("2026-01-10", 0.2),
      funded("2026-02-02", Number.NaN), funded("2026-02-03"), funded("2026-03-02", -1),
    ], "2026-12-23");
    expect(months[0].value).toBe(0.3);
    expect(months[1]).toMatchObject({ count: 2, value: null });
    expect(months[2]).toMatchObject({ count: 1, value: null });
  });
});
