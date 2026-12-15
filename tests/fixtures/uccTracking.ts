import type { UccReview, UccTracking } from "../../src/lib/uccTracking";

export function syntheticLinks(runId: string, debtId: string, lender: string) {
  const key = "a".repeat(64);
  const record: UccTracking = {
    run_id: runId,
    filings: [{
      filing_key: key, filing_number: "SYNTH-UCC-569", status: "active", state: "NY",
      filing_date: "2023-02-01", secured_parties: ["Synthetic Equipment Finance"],
      current: true, revision: 0, debt_ids: [], release_status: "review", release_evidence: null,
      mca_override: "auto", mca_signal: "possible", mca_reason: "The collateral mentions an MCA.", updated_at: null,
    }],
    debts: [{ id: debtId, lender, balance: 8250, payoff: 8000, monthly: 1200, is_mca: true, planned_payoff: true }],
    planned_loans: [{ id: "synthetic-1", name: "Equipment loan", program_key: "equipment", new_loan_ucc: true }],
  };
  const writes: UccReview[] = [];
  function tracking(method: string, path: string, body: unknown) {
    if (method === "GET" && path.endsWith("/ucc-tracking")) return { body: record };
    const payload = body as UccReview & { run_id: string };
    if (method !== "PUT" || !path.endsWith("/ucc-tracking/" + key) || !payload || payload.run_id !== runId
      || payload.revision !== record.filings[0].revision) return { body: {}, status: 409 };
    writes.push(payload);
    record.filings[0] = { ...record.filings[0], ...payload, revision: payload.revision + 1,
      mca_signal: payload.mca_override === "yes" ? "confirmed" : "possible",
      mca_reason: payload.mca_override === "yes" ? "Marked as an MCA by underwriting." : "The collateral mentions an MCA." };
    return { body: record };
  }
  return { record, writes, tracking };
}
