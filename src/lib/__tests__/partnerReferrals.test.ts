import { describe, expect, it } from "vitest";
import { REFERRAL_STATES, referralList, referralProfileProblem } from "../partnerReferrals";
const profile = { opted_in: true, service_states: ["NJ"], service_cities: ["Newark"], service_zips: ["07102"], specialties: ["business_tax" as const], credentials: [{ kind: "cpa" as const, identifier: "STATE-1234", state: "NJ" }] };
describe("partner referral preferences", () => {
  it("retains distinct trimmed service areas without creating duplicate matches", () => { expect(referralList("Newark, Elizabeth\nNewark,  ,Jersey City")).toEqual(["Newark", "Elizabeth", "Jersey City"]); });
  it("keeps ZIP codes as strings so leading zeros survive", () => { expect(referralProfileProblem(profile)).toBeNull(); expect(referralProfileProblem({ ...profile, service_zips: ["7102"] })).toMatch(/five-digit/); });
  it("matches the supported referral jurisdictions rather than unrelated mailing codes", () => { expect(REFERRAL_STATES.some(row => row.code === "PR")).toBe(true); expect(REFERRAL_STATES.some(row => row.code === "AA")).toBe(false); expect(referralProfileProblem({ ...profile, service_states: ["AA"] })).toMatch(/supported US jurisdiction/); });
  it("requires geographic and specialty scope before opting in", () => { expect(referralProfileProblem({ ...profile, service_states: [] })).toMatch(/jurisdiction and specialty/); expect(referralProfileProblem({ ...profile, specialties: [] })).toMatch(/jurisdiction and specialty/); expect(referralProfileProblem({ ...profile, opted_in: false, service_states: [], specialties: [] })).toBeNull(); });
  it("does not accept empty professional evidence identifiers", () => { expect(referralProfileProblem({ ...profile, credentials: [{ ...profile.credentials[0], identifier: " " }] })).toMatch(/identifier/); });
});
