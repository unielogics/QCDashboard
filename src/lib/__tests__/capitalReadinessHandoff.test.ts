import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clearPendingCapitalReadinessHandoff,
  PENDING_CAPITAL_READINESS_HANDOFF_KEY,
  readCapitalReadinessHandoffFragment,
  readPendingCapitalReadinessHandoff,
  storePendingCapitalReadinessHandoff,
  toCapitalReadinessIntakePrefill,
} from "@/lib/capitalReadinessHandoff";

const payload = {
  version: 1,
  source: "capital_readiness_diagnostic",
  locale: "es",
  answers: {
    businessType: "dealer",
    years: "over_2",
    revenue: "1200000",
    grossProfit: "180000",
    netIncome: "60000",
    revenueTrend: "stable",
    debtBurden: "under_10",
    cashRunway: "two_three",
    credit: "fair",
    records: "current",
    bankingBehavior: "clean",
    collateral: "some",
    fundingPurpose: "working_capital",
    propertyDebtService: "",
    occupancy: "",
  },
  result: {
    band: "three_six",
    score: 72,
    coverage: 88,
    grossMargin: 15,
    netMargin: 5,
    propertyDscr: null,
    occupancy: null,
  },
} as const;

afterEach(() => vi.unstubAllGlobals());

function browserWithHandoff(handoff: unknown) {
  const values = new Map<string, string>();
  const replaceState = vi.fn();
  vi.stubGlobal("window", {
    location: {
      hash: `#capital-readiness=${encodeURIComponent(JSON.stringify(handoff))}`,
      pathname: "/funding-review",
      search: "?source=public_site",
    },
    history: { state: null, replaceState },
    sessionStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    },
  });
  return { values, replaceState };
}

describe("Capital Readiness diagnostic handoff", () => {
  it("removes the fragment immediately and returns a validated self-reported payload", () => {
    const replaceState = vi.fn();
    vi.stubGlobal("window", {
      location: {
        hash: `#capital-readiness=${encodeURIComponent(JSON.stringify(payload))}`,
        pathname: "/dealer-ai-underwriter",
        search: "?source=public_site",
      },
      history: { state: { preserved: true }, replaceState },
    });

    const handoff = readCapitalReadinessHandoffFragment();

    expect(handoff).toEqual(payload);
    expect(replaceState).toHaveBeenCalledWith({ preserved: true }, "", "/dealer-ai-underwriter?source=public_site");
    expect(toCapitalReadinessIntakePrefill(handoff!)).toMatchObject({ verification_status: "self_reported_unverified" });
  });

  it("clears but rejects malformed diagnostic data", () => {
    const replaceState = vi.fn();
    vi.stubGlobal("window", {
      location: {
        hash: `#capital-readiness=${encodeURIComponent(JSON.stringify({ ...payload, source: "untrusted" }))}`,
        pathname: "/funding-review",
        search: "",
      },
      history: { state: null, replaceState },
    });

    expect(readCapitalReadinessHandoffFragment()).toBeNull();
    expect(replaceState).toHaveBeenCalledOnce();
  });

  it("stores validated pending data in tab storage and clears it only when asked", () => {
    const values = new Map<string, string>();
    vi.stubGlobal("window", {
      sessionStorage: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, value),
        removeItem: (key: string) => values.delete(key),
      },
    });

    expect(storePendingCapitalReadinessHandoff(payload)).toBe(true);
    expect(readPendingCapitalReadinessHandoff()).toEqual(toCapitalReadinessIntakePrefill(payload));
    expect(readPendingCapitalReadinessHandoff()).not.toBeNull();
    expect(readPendingCapitalReadinessHandoff("client-a")).toEqual(toCapitalReadinessIntakePrefill(payload));
    expect(readPendingCapitalReadinessHandoff("client-b")).toBeNull();
    expect(values.size).toBe(0);
    expect(storePendingCapitalReadinessHandoff(payload)).toBe(true);
    expect(readPendingCapitalReadinessHandoff("client-b")).not.toBeNull();
    clearPendingCapitalReadinessHandoff();
    expect(readPendingCapitalReadinessHandoff()).toBeNull();
  });

  it("discards corrupt pending data instead of attempting to claim it", () => {
    const values = new Map<string, string>([["qc.pendingCapitalReadinessDiagnostic", "{bad-json"]]);
    vi.stubGlobal("window", {
      sessionStorage: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, value),
        removeItem: (key: string) => values.delete(key),
      },
    });

    expect(readPendingCapitalReadinessHandoff()).toBeNull();
    expect(values.size).toBe(0);
  });

  it("round-trips an older v1 handoff without adding a legal structure or changing its facts", () => {
    browserWithHandoff(payload);

    const handoff = readCapitalReadinessHandoffFragment();
    expect(handoff).toEqual(payload);
    expect(storePendingCapitalReadinessHandoff(handoff!)).toBe(true);
    const pending = readPendingCapitalReadinessHandoff("client-a");

    expect(pending).toEqual({ ...payload, verification_status: "self_reported_unverified" });
    expect(pending?.answers).not.toHaveProperty("legalStructure");
    expect(pending?.answers.businessType).toBe("dealer");
  });

  it.each(["llc", "s_corp", "c_corp", "sole_proprietor", "partnership", "nonprofit", "other", "unknown", ""] as const)(
    "preserves the optional legal structure %j through fragment, tab storage and unverified intake prefill",
    (legalStructure) => {
      const withLegalStructure = { ...payload, answers: { ...payload.answers, legalStructure } };
      const { replaceState } = browserWithHandoff(withLegalStructure);

      const handoff = readCapitalReadinessHandoffFragment();
      expect(handoff).toEqual(withLegalStructure);
      expect(replaceState).toHaveBeenCalledWith(null, "", "/funding-review?source=public_site");
      expect(storePendingCapitalReadinessHandoff(handoff!)).toBe(true);
      const pending = readPendingCapitalReadinessHandoff("client-a");
      expect(pending).toEqual({ ...withLegalStructure, verification_status: "self_reported_unverified" });
      expect(toCapitalReadinessIntakePrefill(pending!)).toEqual(pending);
      expect(pending?.answers.businessType).toBe("dealer");
      expect(pending?.answers.revenue).toBe(payload.answers.revenue);
      expect(pending?.result).toEqual(payload.result);
      expect(withLegalStructure.answers).toEqual({ ...payload.answers, legalStructure });
      expect(pending).not.toHaveProperty("entity_type");
      expect(pending).not.toHaveProperty("business_entity_type");
    },
  );

  it.each(["corporation", "LLC", null, 42, {}, []])(
    "erases the fragment and rejects a present invalid legal structure %j",
    (legalStructure) => {
      const invalid = { ...payload, answers: { ...payload.answers, legalStructure } };
      const { replaceState, values } = browserWithHandoff(invalid);

      expect(readCapitalReadinessHandoffFragment()).toBeNull();
      expect(replaceState).toHaveBeenCalledOnce();
      values.set(PENDING_CAPITAL_READINESS_HANDOFF_KEY, JSON.stringify({
        ...invalid,
        verification_status: "self_reported_unverified",
      }));
      expect(readPendingCapitalReadinessHandoff("client-a")).toBeNull();
      expect(values.has(PENDING_CAPITAL_READINESS_HANDOFF_KEY)).toBe(false);
    },
  );
});
