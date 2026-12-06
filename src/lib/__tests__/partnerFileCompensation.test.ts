import { describe, expect, it } from "vitest";
import { fileCompensationDirty, fileCompensationDraft, fileCompensationIntent, fileCompensationSource, fileCompensationValue, partnerTermsLabel, type FileCompensationRead } from "../partnerFileCompensation";
const read = (patch: Partial<FileCompensationRead> = {}): FileCompensationRead => ({ intake_id: "file", company_id: "firm", program_keys: ["dscr"], program_key: "dscr", expected_version: 2, expected_context: "a".repeat(64), source: "file_override", method: "percent", value: 1.5, basis: "funded_principal", require_qc_collected: true, projected_cents: 150000, currency: "USD", earned_cents: 100000, paid_cents: 25000, outstanding_cents: 75000, earned_basis: null, requires_review: false, can_edit: true, earning_eligible: true, requires_amendment: true, ...patch });
describe("per-file partner compensation inputs", () => {
  it("retains exact percent precision and explicit zero waivers", () => {
    expect(fileCompensationValue("percent", "6.1255")).toBe(6.1255);
    expect(fileCompensationValue("percent", "0")).toBe(0);
    expect(fileCompensationValue("fixed", "6500.25")).toBe(6500.25);
    expect(fileCompensationValue("fixed", "0.00")).toBe(0);
  });
  it("rejects ambiguity, negatives, excess precision and overflow", () => {
    for (const value of ["", "1e3", "1,000", "-1", "NaN", "Infinity", "100.0001", "2.12345"]) expect(fileCompensationValue("percent", value)).toBeNull();
    for (const value of ["", "1.005", "100000000.01", ".1"]) expect(fileCompensationValue("fixed", value)).toBeNull();
  });
  it("does not invent rates for absent terms and preserves a saved zero", () => {
    const absent = read({ source: "unconfigured", method: null, value: null, basis: null });
    expect(fileCompensationDraft(absent).value).toBe("");
    expect(fileCompensationIntent(absent, fileCompensationDraft(absent))).toBeNull();
    expect(fileCompensationDraft(read({ value: 0 })).value).toBe("0");
  });
  it("builds a flat preview without percentage fields or financial lifecycle writes", () => {
    const base = read(), draft = { ...fileCompensationDraft(base), method: "fixed" as const, value: "6500.25" };
    expect(fileCompensationIntent(base, draft)).toEqual({ expected_context: base.expected_context, mode: "file_override", program_key: "dscr", method: "fixed", value: 6500.25, basis: "flat", require_qc_collected: true });
    expect(fileCompensationDirty(base, draft)).toBe(true);
  });
  it("reset excludes retained override fields and remains an explicit change", () => {
    const base = read(), draft = { ...fileCompensationDraft(base), mode: "firm_default" as const };
    expect(fileCompensationIntent(base, draft)).toEqual({ expected_context: base.expected_context, mode: "firm_default", program_key: "dscr" });
    expect(fileCompensationDirty(base, draft)).toBe(true);
    expect(fileCompensationDirty(read({ source: "firm_default" }), draft)).toBe(false);
  });
  it("requires a canonical program and valid concurrency context", () => {
    for (const base of [read({ expected_context: "invalid" }), read({ expected_version: -1 }), read({ expected_version: 1.5 })]) expect(fileCompensationIntent(base, fileCompensationDraft(base))).toBeNull();
    expect(fileCompensationIntent(read(), { ...fileCompensationDraft(read()), program: "" })).toBeNull();
  });
  it("shows effective source/version separately from earning eligibility", () => {
    expect(fileCompensationSource("file_override", 3)).toBe("Per-file terms · v3");
    expect(fileCompensationSource("firm_default", 0)).toBe("Firm defaults");
    expect(fileCompensationSource("unconfigured")).toBe("Terms not configured");
    expect(fileCompensationSource(undefined)).toBeNull();
  });
  it("pins matching firm terms only on an explicit user action", () => {
    const base = read({ source: "firm_default", expected_version: 0 }), draft = fileCompensationDraft(base);
    expect(fileCompensationDirty(base, draft)).toBe(false);
    expect(fileCompensationDirty(base, { ...draft, pin: true })).toBe(true);
    expect(fileCompensationIntent(base, { ...draft, pin: true })).not.toHaveProperty("pin");
  });
  it("preserves an exact origination share and treats value zero as its sentinel", () => {
    const base = read({ method: "ratio", basis: "qc_origination_fee", value: 0, share_numerator: 1, share_denominator: 3, require_qc_collected: false });
    const draft = fileCompensationDraft(base);
    expect(partnerTermsLabel(base)).toBe("1/3 of QC origination points");
    expect(fileCompensationDirty(base, draft)).toBe(false);
    expect(fileCompensationIntent(base, draft)).toMatchObject({ method: "ratio", basis: "qc_origination_fee", value: 0, share_numerator: 1, share_denominator: 3, require_qc_collected: false });
    expect(fileCompensationIntent(base, { ...draft, numerator: "0" })).toMatchObject({ share_numerator: 0, share_denominator: 3 });
  });
  it("does not round a share or accept an invalid denominator", () => {
    const base = read(), draft = { ...fileCompensationDraft(base), method: "ratio" as const, numerator: "1", denominator: "3" };
    for (const denominator of ["0", "", "1.5", "1e3", "1000001"]) expect(fileCompensationIntent(base, { ...draft, denominator })).toBeNull();
    expect(fileCompensationIntent(base, { ...draft, numerator: "1.5" })).toBeNull();
    expect(partnerTermsLabel({ method: "ratio", value: 0 })).toBe("Origination share not confirmed");
  });
});
